import { getCollection, type CollectionEntry } from 'astro:content';
import { statuses } from '../content.config';
import topicsYaml from '../../topics.yaml?raw';

type Entry = CollectionEntry<'briefings'>;
type RawTopic = Entry['data']['topics'][number];
type RawSection = RawTopic['sections'][number];
type Answer = Entry['data']['answers'][number];

export type TopicDef = CollectionEntry<'topics'>['data'];
export type Status = (typeof statuses)[number];
// Una PIR de un topic con lo que el informe dice de ella. Un topic v1 (campos planos) es una
// sola sección sin `pir`.
export type Section = Omit<RawSection, 'pir'> & {
  pir?: string;
  label?: string;
  status: Status;
  // Prefijo de los ids de ancla de la sección: "P2" o "x" en v1.
  key: string;
};
export type Topic = {
  id: string;
  name: string;
  icon: string;
  archived: boolean;
  delta: RawTopic['delta'];
  confidence?: RawTopic['confidence'];
  reading?: string;
  status: Status;
  sections: Section[];
};
// Una PIR de topics.yaml con la respuesta de este informe.
export type Question = Omit<Answer, 'pir'> & {
  id: string;
  topic: string;
  question: string;
  priority: TopicDef['pirs'][number]['priority'];
};
export type Briefing = Omit<Entry, 'data'> & {
  data: Omit<Entry['data'], 'topics' | 'answers'> & { topics: Topic[]; questions: Question[] };
};

// Como mucho una sección "importante" por informe: si todo es importante, nada lo es.
const IMPORTANT_BUDGET = 1;

const confRank = { alta: 2, media: 1, baja: 0 } as const;
const rank: Record<Status, number> = { 'sin-novedad': 0, ligera: 1, importante: 2 };

// Topics en el orden de topics.yaml (la colección no lo garantiza), con los archivados.
export async function allDefs(): Promise<TopicDef[]> {
  const pos = (id: string) => topicsYaml.indexOf(`- id: ${id}\n`);
  return (await getCollection('topics')).map((t) => t.data).sort((a, b) => pos(a.id) - pos(b.id));
}

// Topics vigentes: los archivados no salen en el índice, la configuración ni los interruptores.
export async function topicDefs(): Promise<TopicDef[]> {
  return (await allDefs()).filter((t) => !t.archived);
}

// Une el informe con topics.yaml: nombre e icono de cada topic, una pregunta por PIR con su
// respuesta, y las secciones con su etiqueta. Falla si falta un topic en topics.yaml o una
// respuesta a una PIR.
function join(e: Entry, defs: TopicDef[]): Briefing {
  const d = e.data;
  const byId = new Map(defs.map((t) => [t.id, t]));
  const answers = new Map(d.answers.map((a) => [a.pir, a]));
  const where = `src/content/briefings/${e.id}.md`;

  const questions: Question[] = [];
  for (const t of d.topics) {
    const def = byId.get(t.id);
    if (!def) throw new Error(`${where}: el topic "${t.id}" no está en topics.yaml`);
    for (const pir of def.pirs) {
      const a = answers.get(pir.id);
      if (!a) throw new Error(`${where}: falta la respuesta a la PIR ${pir.id} (${def.name})`);
      const { pir: _, ...rest } = a;
      questions.push({ ...rest, id: pir.id, topic: t.id, question: pir.question, priority: pir.priority });
      answers.delete(pir.id);
    }
    for (const s of t.sections) {
      if (!def.pirs.some((p) => p.id === s.pir)) {
        throw new Error(`${where}: la sección ${s.pir} no es una PIR de "${t.id}"`);
      }
    }
  }
  if (answers.size) {
    throw new Error(`${where}: respuestas a PIR que no existen: ${[...answers.keys()].join(', ')}`);
  }

  return withStatus(e, defs, questions);
}

const hasNews = (s: RawSection | Omit<RawSection, 'pir'>) =>
  s.points.length > 0 && s.delta !== 'SIN CAMBIOS' && s.delta !== 'NO DISPONIBLE';

const confirmed = (s: Omit<RawSection, 'pir'>) => {
  const facts = s.points.filter((p) => p.kind === 'hecho');
  return facts.length ? facts.filter((p) => p.confirmedBy.length > 0).length / facts.length : 0;
};

// Importancia de cada sección, calculada:
// - sin-novedad: sin cambios o sin hechos.
// - importante: la mejor candidata de todo el informe (cupo IMPORTANT_BUDGET). Candidata = hay
//   novedad, confianza media o alta, y responde una PIR de prioridad alta. Gana la confianza más
//   alta y, a igualdad, la mayor parte de hechos confirmados por otra fuente.
// - ligera: el resto con novedad.
// El estado de un topic es el más alto de sus secciones.
function withStatus(e: Entry, defs: TopicDef[], questions: Question[]): Briefing {
  const byId = new Map(defs.map((t) => [t.id, t]));

  // Normaliza: un topic v1 es una sola sección sin PIR.
  const drafts = e.data.topics.map((t) => {
    const def = byId.get(t.id)!;
    const { sections, ...flat } = t;
    const list: (Omit<RawSection, 'pir'> & { pir?: string })[] = sections.length ? sections : [flat];
    return { t, def, list };
  });

  const candidates: { s: Omit<RawSection, 'pir'>; topic: string }[] = [];
  for (const { t, list } of drafts) {
    for (const s of list) {
      if (!hasNews(s) || (s.confidence !== 'alta' && s.confidence !== 'media')) continue;
      const own = 'pir' in s && s.pir ? [s.pir] : undefined;
      const open = questions.some(
        (q) => q.topic === t.id && q.priority === 'alta' && q.answered && (!own || own.includes(q.id)),
      );
      if (open) candidates.push({ s, topic: t.id });
    }
  }
  const important = new Set(
    candidates
      .sort(
        (a, b) =>
          confRank[b.s.confidence!] - confRank[a.s.confidence!] || confirmed(b.s) - confirmed(a.s),
      )
      .slice(0, IMPORTANT_BUDGET)
      .map((c) => c.s),
  );

  const topics: Topic[] = drafts.map(({ t, def, list }) => {
    const sections: Section[] = list.map((s) => {
      const pir = 'pir' in s ? s.pir : undefined;
      return {
        ...s,
        pir,
        label: pir ? def.pirs.find((p) => p.id === pir)?.label : undefined,
        key: pir ?? 'x',
        status: important.has(s) ? 'importante' : hasNews(s) ? 'ligera' : 'sin-novedad',
      };
    });
    const status = sections.reduce<Status>((top, s) => (rank[s.status] > rank[top] ? s.status : top), 'sin-novedad');
    const withConf = sections.filter((s) => s.confidence).sort((a, b) => confRank[b.confidence!] - confRank[a.confidence!]);
    return {
      id: t.id,
      name: def.name,
      icon: def.icon,
      archived: def.archived,
      delta: t.delta,
      confidence: t.confidence ?? withConf[0]?.confidence,
      reading: t.reading ?? sections.find((s) => hasNews(s) && s.reading)?.reading,
      status,
      sections,
    };
  });

  const { answers: _, ...data } = e.data;
  return { ...e, data: { ...data, topics, questions } };
}

export const statusLabel: Record<Status, string> = {
  'sin-novedad': 'Sin novedad',
  ligera: 'Novedades',
  importante: 'Importante',
};

export type AnswerState = NonNullable<Answer['state']>;

// Respuesta vacía que el worker escribe cuando no hay nada.
const noAnswer = 'Nada en la ventana.';

// Estado de una respuesta. Sin `state` (informes hasta el 9 de diciembre de 2026) hay que
// deducirlo: entonces `answered: false` también marcaba las respuestas a medias, que sí traen texto.
export const answerState = (q: Pick<Answer, 'answered' | 'state' | 'answer'>): AnswerState =>
  q.state ?? (q.answered ? 'respondida' : q.answer.trim() && q.answer.trim() !== noAnswer ? 'parcial' : 'sin-respuesta');

export const answerLabel: Record<AnswerState, string> = {
  respondida: 'Respondida',
  parcial: 'Parcial',
  'sin-respuesta': 'Sin respuesta',
};

export const kindLabel: Record<Section['points'][number]['kind'], string> = {
  hecho: 'Hecho',
  juicio: 'Juicio',
  asuncion: 'Asunción',
  'sin-juicio': 'Sin juicio',
};

// El estado más alto entre los topics del briefing.
export function topStatus(b: Briefing): Status {
  return b.data.topics.reduce<Status>(
    (top, t) => (rank[t.status] > rank[top] ? t.status : top),
    'sin-novedad',
  );
}

// URL del artículo de un medio que confirma o matiza un hecho de la sección, si el informe la trae.
export function outletUrl(s: Section, outlet: string): string | undefined {
  for (const c of s.cites) {
    const e = c.echoes.find((x) => x.outlet === outlet && x.url);
    if (e) return e.url;
  }
}

// Fuentes originales citadas en todo el briefing.
export function originalSources(b: Briefing): number {
  return b.data.topics.reduce((n, t) => n + t.sections.reduce((m, s) => m + s.cites.length, 0), 0);
}

// Secciones con novedad y las que no, de un topic.
export function splitSections(t: Topic) {
  const quiet = t.sections.filter((s) => s.points.length === 0);
  return { news: t.sections.filter((s) => s.points.length > 0), quiet };
}

// Formato de stripe.dev: 2026.12.08
export function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}.${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())}`;
}

// Fecha larga en español: "Martes 8 de diciembre de 2026". Zona Europe/Madrid para que el día
// no se mueva (la fecha del front matter es medianoche UTC).
export function longDate(d: Date): string {
  const f = new Intl.DateTimeFormat('es-ES', {
    timeZone: 'Europe/Madrid',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const text = f.format(d).replace(',', '');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Titular del informe: el del front matter o, si falta, la primera línea del resumen.
export function headlineOf(b: Briefing): string {
  return b.data.headline ?? b.data.summary[0] ?? b.data.title;
}

const months = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

// Año, mes y semana ISO de una fecha, como claves de filtro.
export function period(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();

  // Semana ISO: la del jueves de esa semana.
  const thu = new Date(Date.UTC(year, month, d.getUTCDate()));
  thu.setUTCDate(thu.getUTCDate() + 3 - ((thu.getUTCDay() + 6) % 7));
  const weekYear = thu.getUTCFullYear();
  const week = Math.ceil(((thu.getTime() - Date.UTC(weekYear, 0, 1)) / 86400000 + 1) / 7);

  // Lunes y domingo de la semana, para la etiqueta.
  const mon = new Date(thu);
  mon.setUTCDate(thu.getUTCDate() - 3);
  const sun = new Date(thu);
  sun.setUTCDate(thu.getUTCDate() + 3);

  return {
    year: String(year),
    month: `${year}-${p(month + 1)}`,
    monthLabel: months[month],
    week: `${weekYear}-W${p(week)}`,
    weekLabel: `S${p(week)} · ${mon.getUTCDate()}–${sun.getUTCDate()} ${months[sun.getUTCMonth()].slice(0, 3).toLowerCase()}`,
  };
}

export async function allBriefings(): Promise<Briefing[]> {
  const [all, defs] = await Promise.all([getCollection('briefings'), allDefs()]);
  return all.map((e) => join(e, defs)).sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}
