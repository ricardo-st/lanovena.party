import { getCollection, type CollectionEntry } from 'astro:content';
import type { Briefing, Section } from './brief';

export type Unit = CollectionEntry<'analisis'>['data']['units'][number];

// Una frase del texto de un minuto y el detalle del que sale: un punto o una sección.
export type Sentence = { text: string; why?: string };

// Parte de las palabras de la frase que tiene que estar en el detalle para enlazarlo.
const MIN_SHARE = 0.34;
// Palabras cortas y comunes que no dicen de dónde sale una frase.
const STOP = new Set(
  'para como sobre entre desde hasta pero porque cuando donde segun tras ante este esta estos estas ese esa esos esas aquel tiene tienen sera seran puede pueden hace hacen informa informan afirma dice dicen segun otro otra otros otras todo toda todos todas cada mismo misma sido estan esta habia haber hubo'.split(' '),
);

// Id de ancla y de plantilla de un punto y de una sección.
export const pointId = (topic: string, s: Section, i: number) => `why-${topic}-${s.key}-${i}`;
export const sectionId = (topic: string, s: Section) => `why-${topic}-${s.key}`;

// "180.713 euros" → ["180", "713", "euros"]. Sin tildes ni mayúsculas.
function words(text: string): Set<string> {
  const plain = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const out = new Set<string>();
  for (const w of plain.match(/[a-z0-9]+/g) ?? []) {
    if (/^\d+$/.test(w) ? w.length >= 2 : w.length >= 4 && !STOP.has(w)) out.add(w);
  }
  return out;
}

// Frases de un párrafo. No corta "180.713" ni "EE. UU." seguido de minúscula.
export function split(p: string): string[] {
  return p
    .split(/(?<=[.!?…])\s+(?=[«"¿¡\p{Lu}])/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

type Target = { id: string; words: Set<string> };

// Todo lo que una frase del resumen puede citar: cada punto y el titular y BLUF de cada sección.
function targets(b: Briefing): Target[] {
  const out: Target[] = [];
  for (const t of b.data.topics) {
    for (const s of t.sections) {
      if (s.points.length === 0) continue;
      s.points.forEach((p, i) => {
        if (p.kind !== 'sin-juicio') out.push({ id: pointId(t.id, s, i), words: words(p.text) });
      });
      out.push({ id: sectionId(t.id, s), words: words(`${s.headline ?? ''} ${s.bluf ?? ''}`) });
    }
  }
  return out;
}

// Une cada frase del texto de un minuto con el detalle que más palabras comparte con ella.
// Ejemplo: "La Policía eleva a 180.713 euros…" → el punto de P2 que da esa cifra.
export function trace(b: Briefing, paragraphs: string[]): Sentence[][] {
  const all = targets(b);
  return paragraphs.map((p) =>
    split(p).map((text) => {
      const own = words(text);
      if (own.size === 0) {
        return { text };
      }

      let best: Target | undefined;
      let score = 0;
      for (const t of all) {
        let shared = 0;
        for (const w of own) {
          if (t.words.has(w)) shared++;
        }
        if (shared / own.size > score) {
          score = shared / own.size;
          best = t;
        }
      }
      return score >= MIN_SHARE ? { text, why: best!.id } : { text };
    }),
  );
}

// El análisis de cada PIR de un informe, si el worker lo publicó: "politica/P1" → unidad.
export async function unitsOf(id: string): Promise<Map<string, Unit>> {
  const entry = (await getCollection('analisis')).find((e) => e.id === id);
  return new Map((entry?.data.units ?? []).map((u) => [`${u.topic}/${u.pir}`, u]));
}

// Fiabilidad de la fuente y credibilidad de la información en el código Admiralty: "B2".
const reliability: Record<string, string> = {
  A: 'fuente completamente fiable',
  B: 'fuente normalmente fiable',
  C: 'fuente bastante fiable',
  D: 'fuente no siempre fiable',
  E: 'fuente poco fiable',
  F: 'fiabilidad de la fuente sin evaluar',
};
const credibility: Record<string, string> = {
  '1': 'confirmado por otras fuentes',
  '2': 'probablemente cierto',
  '3': 'posiblemente cierto',
  '4': 'dudoso',
  '5': 'improbable',
  '6': 'veracidad sin evaluar',
};

export function gradeLabel(grade: string): string {
  const parts = [reliability[grade[0]], credibility[grade[1]]].filter(Boolean);
  return parts.join(', ');
}

// Una frase de la sección contada en prosa: su tipo, sus citas literales o los puntos de los que
// sale (formato del prototipo).
export type Kind = 'hecho' | 'contexto' | 'juicio' | 'asuncion' | 'nota';
export type Quote = { outlet: string; url?: string; text: string };
export type Said = { text: string; kind?: Kind; points: number[]; quotes: Quote[] };
export type Story = { title: string; paragraphs: Said[][]; skip?: string };

// Id de la plantilla de una frase. Con citas, la suya (n es su orden en la sección); si no, la de
// su punto, la de varios puntos o la de la sección.
export const saidId = (topic: string, s: Section, x: Pick<Said, 'points' | 'quotes'>, n: number) =>
  x.quotes.length
    ? `why-${topic}-${s.key}-s${n}`
    : x.points.length
      ? `why-${topic}-${s.key}-${x.points.join('-')}`
      : sectionId(topic, s);

// Un juicio y una asunción no son hechos: el texto los marca.
export const kindMark: Partial<Record<Kind, string>> = { juicio: 'juicio', asuncion: 'asunción' };

// "Que la negociación llega…" → "la negociación llega…".
const lower = (t: string) => t.replace(/^Que\s+/i, '').replace(/^\p{Lu}/u, (c) => c.toLowerCase());

// Una frase que solo dice que la fuente calla no es una noticia: "La fuente no da cifras".
const silence = /^(la (fuente|nota|lista)|el texto)\b.*\bno (informa|da|detalla|concreta|dice)\b/i;

// La sección en prosa. Si el worker no la escribió (informes hasta el 9 de diciembre de 2026),
// se arma con lo que hay, sin etiquetas: hechos, contexto, juicio con su probabilidad, asunción y
// "por qué importa". Sin el BLUF, que repite los hechos, ni las frases que solo dicen que la
// fuente calla. Un juicio retirado no sale. `siblings` son las otras secciones del topic: un
// "por qué importa" que se repite en todas es el del topic, no el de esta noticia.
export function storyOf(s: Section, siblings: Section[] = []): Story {
  if (s.story) {
    return { title: s.story.title ?? s.headline ?? '', paragraphs: s.story.paragraphs, skip: s.story.skip };
  }

  const said = (text: string, points: number[], kind?: Kind): Said => ({ text, kind, points, quotes: [] });
  const sentences = (text: string) => split(text).flatMap((x) => x.split(' · ')).filter((x) => !silence.test(x));
  const loose = (text: string | undefined, kind: Kind): Said[] => (text ? sentences(text).map((t) => said(t, [], kind)) : []);
  const facts: Said[] = [];
  const then: Said[] = [];
  s.points.forEach((p, i) => {
    if (p.kind === 'sin-juicio') {
      return;
    }
    if (p.kind === 'asuncion') {
      then.push(said(`Eso supone que ${lower(p.text)}`, [i], 'asuncion'));
      return;
    }
    if (p.kind === 'juicio') {
      const odds = [p.probability, p.deadline].filter(Boolean).join(', ');
      then.push(said(odds ? `${p.text.replace(/\.$/, '')} (${odds}).` : p.text, [i], 'juicio'));
      return;
    }
    facts.push(...sentences(p.text).map((t) => said(t, [i], 'hecho')));
  });

  const generic = siblings.some((x) => x !== s && x.why && x.why === s.why);
  const paragraphs = [facts, loose(s.context, 'contexto'), then, generic ? [] : loose(s.why, 'nota')].filter(
    (p) => p.length > 0,
  );
  return { title: s.headline ?? '', paragraphs };
}

// Si una sección tiene algo que contar: puntos y una historia que no se descartó.
export const hasStory = (s: Section) => s.points.length > 0 && !s.story?.skip;
