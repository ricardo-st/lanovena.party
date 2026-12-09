import { getCollection, getEntry, type CollectionEntry } from 'astro:content';
import { allBriefings, type Briefing } from './brief';

export type Medio = CollectionEntry<'medios'>['data'];
export type Investigation = CollectionEntry<'investigaciones'>['data'];

export const statusLabel: Record<Medio['status'], string> = {
  aprobado: 'Aprobado',
  revisar: 'Revisar',
  vetado: 'Vetado',
};

export const kindLabel: Record<Medio['kind'], string> = {
  agencia: 'Agencia',
  diario: 'Diario',
  television: 'Televisión',
  radio: 'Radio',
  digital: 'Digital',
  oficial: 'Oficial',
  academico: 'Académico',
  preprint: 'Preprint',
  empresa: 'Empresa',
  organizador: 'Organizador',
  'nota-de-prensa': 'Nota de prensa',
  blog: 'Blog',
  agregador: 'Agregador',
};

export const orientationLabel: Record<Medio['orientation'], string> = {
  izq: 'Izquierda',
  'cen-izq': 'Centro-izq.',
  cen: 'Centro',
  'cen-der': 'Centro-der.',
  der: 'Derecha',
  'n/a': '—',
};

export async function allMedios(): Promise<Medio[]> {
  const all = (await getCollection('medios')).map((m) => m.data);
  return all.sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

// Minúsculas y sin tildes: "El País" == "el pais".
const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

// "https://www.elpais.com/x" -> "elpais.com".
const bareDomain = (s: string) =>
  norm(s)
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split(/[/?#\s]/)[0];

let index: Promise<{ byName: Map<string, string>; domains: Set<string> }> | undefined;

function build() {
  index ??= allMedios().then((list) => ({
    byName: new Map(list.map((m) => [norm(m.name), m.domain])),
    domains: new Set(list.map((m) => m.domain)),
  }));
  return index;
}

// Dominio de la ficha de un medio citado por nombre o dominio: coincidencia exacta y, si no,
// el dominio padre (`madrid.elmundo.es` -> `elmundo.es`).
export async function findMedio(name: string): Promise<string | undefined> {
  const { byName, domains } = await build();
  const byNm = byName.get(norm(name));
  if (byNm) return byNm;

  let d = bareDomain(name);
  if (!d.includes('.')) return undefined;
  while (d.includes('.')) {
    if (domains.has(d)) return d;
    d = d.slice(d.indexOf('.') + 1);
  }
}

// Nombres de medio citados en una sección del informe.
function outletNames(b: Briefing): string[] {
  const names: string[] = [];
  for (const t of b.data.topics) {
    for (const s of t.sections) {
      for (const c of s.cites) {
        names.push(c.outlet, ...c.echoes.map((e) => e.outlet));
      }
      for (const p of s.points) {
        names.push(...p.confirmedBy);
        if (p.nuance) names.push(p.nuance.outlet);
      }
      names.push(...s.background.map((x) => x.outlet));
    }
  }
  return names;
}

// Briefings (más recientes primero) que citan cada ficha.
export async function citedBy(): Promise<Map<string, Briefing[]>> {
  const out = new Map<string, Briefing[]>();
  for (const b of await allBriefings()) {
    const found = new Set<string>();
    for (const n of outletNames(b)) {
      const d = await findMedio(n);
      if (d) found.add(d);
    }
    for (const d of found) out.set(d, [...(out.get(d) ?? []), b]);
  }
  return out;
}

// Investigación guardada de un dominio, si la hay.
export async function investigationOf(domain: string): Promise<Investigation | undefined> {
  return (await getEntry('investigaciones', domain))?.data;
}

// Número de pruebas de cada dominio con investigación.
export async function evidenceCounts(): Promise<Map<string, number>> {
  const all = await getCollection('investigaciones');
  return new Map(all.map((e) => [e.data.domain, e.data.evidence.length]));
}

// Ancla de una prueba: "E2" -> "e2".
export const evidenceAnchor = (id: string) => id.toLowerCase();

export interface CiteSpan {
  text: string;
  // Id de la prueba, si el trozo es una cita (E2) que existe.
  id?: string;
}

// Parte un texto en trozos y marca las citas "E2" que apuntan a una prueba que existe.
export function citeSpans(text: string, ids: Set<string>): CiteSpan[] {
  return text
    .split(/\b(E\d+)\b/)
    .filter((t) => t !== '')
    .map((t) => (ids.has(t) ? { text: t, id: t } : { text: t }));
}
