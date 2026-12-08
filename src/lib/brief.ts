import { getCollection, type CollectionEntry } from 'astro:content';
import { statuses } from '../content.config';
import topicsYaml from '../../topics.yaml?raw';

type Entry = CollectionEntry<'briefings'>;
type RawTopic = Entry['data']['topics'][number];
type Answer = Entry['data']['answers'][number];

export type TopicDef = CollectionEntry<'topics'>['data'];
export type Status = (typeof statuses)[number];
export type Topic = RawTopic & { name: string; icon: string; status: Status };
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

// Como mucho un topic "importante" por informe: si todo es importante, nada lo es.
const IMPORTANT_BUDGET = 1;

const confRank = { alta: 2, media: 1, baja: 0 } as const;

// Topics en el orden de topics.yaml (la colección no lo garantiza).
export async function topicDefs(): Promise<TopicDef[]> {
  const pos = (id: string) => topicsYaml.indexOf(`- id: ${id}\n`);
  return (await getCollection('topics')).map((t) => t.data).sort((a, b) => pos(a.id) - pos(b.id));
}

// Une el informe con topics.yaml: nombre e icono de cada topic, y una pregunta por PIR con su
// respuesta. Falla si falta un topic en topics.yaml o una respuesta a una PIR.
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
  }
  if (answers.size) {
    throw new Error(`${where}: respuestas a PIR que no existen: ${[...answers.keys()].join(', ')}`);
  }

  const topics = d.topics.map((t) => ({ ...t, name: byId.get(t.id)!.name, icon: byId.get(t.id)!.icon }));
  return withStatus(e, topics, questions);
}

// Importancia de cada topic, calculada:
// - sin-novedad: sin cambios o sin hechos.
// - importante: el mejor candidato (cupo IMPORTANT_BUDGET). Candidato = hay novedad, confianza
//   media o alta, y responde una PIR de prioridad alta. Gana la confianza más alta y, a igualdad,
//   la mayor parte de hechos confirmados por otra fuente.
// - ligera: el resto con novedad.
function withStatus(
  e: Entry,
  raw: (RawTopic & { name: string; icon: string })[],
  questions: Question[],
): Briefing {
  const hasNews = (t: RawTopic) =>
    t.points.length > 0 && t.delta !== 'SIN CAMBIOS' && t.delta !== 'NO DISPONIBLE';
  const confirmed = (t: RawTopic) => {
    const facts = t.points.filter((p) => p.kind === 'hecho');
    return facts.length ? facts.filter((p) => p.confirmedBy.length > 0).length / facts.length : 0;
  };

  const important = new Set(
    raw
      .filter(
        (t) =>
          hasNews(t) &&
          (t.confidence === 'alta' || t.confidence === 'media') &&
          questions.some((q) => q.topic === t.id && q.priority === 'alta' && q.answered),
      )
      .sort(
        (a, b) =>
          confRank[b.confidence!] - confRank[a.confidence!] || confirmed(b) - confirmed(a),
      )
      .slice(0, IMPORTANT_BUDGET)
      .map((t) => t.id),
  );

  const topics = raw.map((t) => ({
    ...t,
    status: (important.has(t.id) ? 'importante' : hasNews(t) ? 'ligera' : 'sin-novedad') as Status,
  }));
  const { answers: _, ...data } = e.data;
  return { ...e, data: { ...data, topics, questions } };
}

export const statusLabel: Record<Status, string> = {
  'sin-novedad': 'Sin novedad',
  ligera: 'Novedades',
  importante: 'Importante',
};

export const answeredLabel = (answered: boolean) => (answered ? 'Respondida' : 'No respondida');

export const kindLabel: Record<Topic['points'][number]['kind'], string> = {
  hecho: 'Hecho',
  juicio: 'Juicio',
  asuncion: 'Asunción',
  'sin-juicio': 'Sin juicio',
};

const rank: Record<Status, number> = { 'sin-novedad': 0, ligera: 1, importante: 2 };

// El estado más alto entre los topics del briefing.
export function topStatus(b: Briefing): Status {
  return b.data.topics.reduce<Status>(
    (top, t) => (rank[t.status] > rank[top] ? t.status : top),
    'sin-novedad',
  );
}

// URL del artículo de un medio que confirma o matiza un hecho del topic, si el informe la trae.
export function outletUrl(t: Topic, outlet: string): string | undefined {
  for (const c of t.cites) {
    const e = c.echoes.find((x) => x.outlet === outlet && x.url);
    if (e) return e.url;
  }
}

// Fuentes originales citadas en todo el briefing.
export function originalSources(b: Briefing): number {
  return b.data.topics.reduce((n, t) => n + t.cites.length, 0);
}

// Formato de stripe.dev: 2026.12.08
export function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}.${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())}`;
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
  const [all, defs] = await Promise.all([getCollection('briefings'), topicDefs()]);
  return all.map((e) => join(e, defs)).sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}
