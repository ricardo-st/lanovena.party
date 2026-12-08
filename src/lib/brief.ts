import { getCollection, type CollectionEntry } from 'astro:content';
import { statuses } from '../content.config';

type Entry = CollectionEntry<'briefings'>;
type RawTopic = Entry['data']['topics'][number];

export type Status = (typeof statuses)[number];
export type Topic = RawTopic & { status: Status };
export type Briefing = Omit<Entry, 'data'> & {
  data: Omit<Entry['data'], 'topics'> & { topics: Topic[] };
};
export type Question = Entry['data']['questions'][number];

// Como mucho un topic "importante" por informe: si todo es importante, nada lo es.
const IMPORTANT_BUDGET = 1;

const confRank = { alta: 2, media: 1, baja: 0 } as const;

// Importancia de cada topic, calculada:
// - sin-novedad: sin cambios o sin hechos.
// - importante: el mejor candidato (cupo IMPORTANT_BUDGET). Candidato = hay novedad, confianza
//   media o alta, y responde una PIR de prioridad alta. Gana la confianza más alta y, a igualdad,
//   la mayor parte de hechos confirmados por otra fuente.
// - ligera: el resto con novedad.
function withStatus(e: Entry): Briefing {
  const d = e.data;
  const hasNews = (t: RawTopic) =>
    t.points.length > 0 && t.delta !== 'SIN CAMBIOS' && t.delta !== 'NO DISPONIBLE';
  const confirmed = (t: RawTopic) => {
    const facts = t.points.filter((p) => p.kind === 'hecho');
    return facts.length ? facts.filter((p) => p.confirmedBy.length > 0).length / facts.length : 0;
  };

  const important = new Set(
    d.topics
      .filter(
        (t) =>
          hasNews(t) &&
          (t.confidence === 'alta' || t.confidence === 'media') &&
          d.questions.some((q) => q.topic === t.id && q.priority === 'alta' && q.state === 'respondida'),
      )
      .sort(
        (a, b) =>
          confRank[b.confidence!] - confRank[a.confidence!] || confirmed(b) - confirmed(a),
      )
      .slice(0, IMPORTANT_BUDGET)
      .map((t) => t.id),
  );

  const topics = d.topics.map((t) => ({
    ...t,
    status: (important.has(t.id) ? 'importante' : hasNews(t) ? 'ligera' : 'sin-novedad') as Status,
  }));
  return { ...e, data: { ...d, topics } };
}

export const statusLabel: Record<Status, string> = {
  'sin-novedad': 'Sin novedad',
  ligera: 'Novedades',
  importante: 'Importante',
};

export const stateLabel: Record<Question['state'], string> = {
  respondida: 'Respondida',
  parcial: 'Parcial',
  'sin-respuesta': 'Sin respuesta',
};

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
  const all = await getCollection('briefings');
  return all.map(withStatus).sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}
