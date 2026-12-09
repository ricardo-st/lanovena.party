import { defineCollection } from 'astro:content';
import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Importancia de un topic en el briefing. No va en los datos: la calcula src/lib/brief.ts.
export const statuses = ['sin-novedad', 'ligera', 'importante'] as const;
export const confidences = ['alta', 'media', 'baja'] as const;

// Medio que repite, confirma o matiza la cita original.
const echo = z.object({
  outlet: z.string(),
  verb: z.enum(['confirma', 'matiza', 'reproduce']),
  quote: z.string(),
  note: z.string().optional(),
  url: z.string().url().optional(),
});

// Cita literal numerada: [n] en los puntos.
const cite = z.object({
  n: z.number().int().positive(),
  outlet: z.string(),
  quote: z.string(),
  url: z.string().url().optional(),
  echoes: z.array(echo).default([]),
});

// Cita de contexto (anterior a la ventana).
const background = z.object({
  outlet: z.string(),
  date: z.string(),
  quote: z.string(),
  url: z.string().url().optional(),
});

const point = z.object({
  kind: z.enum(['hecho', 'juicio', 'asuncion', 'sin-juicio']),
  text: z.string(),
  ref: z.number().int().positive().optional(),
  // Código Admiralty de la fuente: A1, B2, F6...
  grade: z.string().optional(),
  confirmedBy: z.array(z.string()).default([]),
  nuance: z.object({ outlet: z.string(), note: z.string().optional() }).optional(),
  // Solo juicios: "probable (55–80 %)" y plazo.
  probability: z.string().optional(),
  deadline: z.string().optional(),
});

const deltas = ['NUEVO', 'ACTUALIZADO', 'REVISADO', 'REVERTIDO', 'SIN CAMBIOS', 'NO DISPONIBLE'] as const;

// Contenido de un análisis: una PIR (sección) en v2, o todo el topic en v1.
const body = {
  delta: z.enum(deltas),
  confidence: z.enum(confidences).optional(),
  confidenceWhy: z.string().optional(),
  headline: z.string().optional(),
  // Lectura corta (≤8 palabras) para la tabla del resumen.
  reading: z.string().optional(),
  bluf: z.string().optional(),
  context: z.string().optional(),
  points: z.array(point).default([]),
  why: z.string().optional(),
  sourcesLine: z.string().optional(),
  gaps: z.string().optional(),
  cites: z.array(cite).default([]),
  background: z.array(background).default([]),
  // La sección contada en prosa: título corto y párrafos de frases. Una frase de hecho o de
  // contexto lleva sus citas literales; un juicio, una asunción o una nota del analista, no.
  // `points` (índices de `points`, desde 0) es el formato del prototipo del 9 de diciembre.
  // Con `skip`, la sección no sale: no cuenta nada nuevo o ningún hecho pasó la verificación.
  story: z
    .object({
      title: z.string().optional(),
      skip: z.string().optional(),
      paragraphs: z.array(
        z.array(
          z.object({
            text: z.string(),
            kind: z.enum(['hecho', 'contexto', 'juicio', 'asuncion', 'nota']).optional(),
            points: z.array(z.number().int().nonnegative()).default([]),
            quotes: z.array(z.object({ outlet: z.string(), url: z.string().url().optional(), text: z.string() })).default([]),
          }),
        ),
      ),
    })
    .optional(),
};

// Sección de un topic (v2): una PIR. Sin novedad lleva solo `pir` y `delta: SIN CAMBIOS`.
const section = z.object({ pir: z.string(), ...body });

// Lo que el informe dice de un topic. Nombre, icono y PIR están en topics.yaml.
// v1: campos planos (un topic = una sección). v2: `sections`.
const topic = z.object({
  id: z.string(),
  ...body,
  sections: z.array(section).default([]),
});

// Respuesta del informe a una PIR de topics.yaml. Cada PIR tiene una en cada informe,
// aunque sea "Nada en la ventana": src/lib/brief.ts lo comprueba.
const answer = z.object({
  pir: z.string(),
  answered: z.boolean(),
  // Tres estados. Los informes anteriores al 9 de diciembre de 2026 no lo tienen: vale `answered`.
  state: z.enum(['respondida', 'parcial', 'sin-respuesta']).optional(),
  answer: z.string(),
});

const briefings = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/briefings' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    cutoff: z.string(),
    // Ventana de recogida, texto libre: "7 dic 16:03 → 8 dic 16:03".
    window: z.string(),
    run: z.enum(['real', 'prueba']).default('real'),
    failedSources: z.array(z.string()).default([]),
    credits: z.number().int().nonnegative().default(0),
    model: z.string().optional(),
    readingMinutes: z.number().int().positive(),
    // Mini resumen de todo el informe, escrito por el worker. Sin él, vale la primera línea del resumen.
    headline: z.string().optional(),
    // Una frase para el índice.
    lede: z.string(),
    // El informe en prosa, un párrafo por tema: se lee en un minuto. Los informes v1 no lo tienen.
    text: z.array(z.string()).optional(),
    summary: z.array(z.string()),
    watch: z.string().optional(),
    // Dominios de las fichas de medios que escribió este informe.
    newOutlets: z.array(z.string()).default([]),
    answers: z.array(answer),
    topics: z.array(topic),
  }),
});

// topics.yaml en la raíz: topics, icono (pixelarticons) y PIR.
const topics = defineCollection({
  loader: file('./topics.yaml'),
  schema: z.object({
    id: z.string(),
    name: z.string(),
    icon: z.string(),
    // Topic retirado: sigue en el fichero para los briefings viejos, pero no se ofrece.
    archived: z.boolean().default(false),
    pirs: z.array(
      z.object({
        id: z.string(),
        priority: z.enum(['alta', 'media']),
        // 1 a 3 palabras, título de la sección.
        label: z.string().optional(),
        // Consultas de búsqueda de la PIR: las usa el worker, el sitio solo las acepta.
        searches: z.array(z.string()).optional(),
        question: z.string(),
      }),
    ),
  }),
});

// Ficha de un medio (design v2, sección 4). Una por dominio registrable.
export const outletStatuses = ['aprobado', 'revisar', 'vetado'] as const;
export const outletKinds = [
  'agencia', 'diario', 'television', 'radio', 'digital', 'oficial', 'academico', 'preprint',
  'empresa', 'organizador', 'nota-de-prensa', 'blog', 'agregador',
] as const;

const medios = defineCollection({
  // El id es el dominio: el slug por defecto le quitaría los puntos.
  loader: glob({
    pattern: '*.yaml',
    base: './src/content/medios',
    generateId: ({ data }) => String(data.domain),
  }),
  schema: z.object({
    domain: z.string(),
    name: z.string(),
    status: z.enum(outletStatuses),
    kind: z.enum(outletKinds),
    country: z.string().optional(),
    language: z.string().optional(),
    owner: z.string().optional(),
    orientation: z.enum(['izq', 'cen-izq', 'cen', 'cen-der', 'der', 'n/a']).default('n/a'),
    admiralty: z.string().regex(/^[A-F]$/).optional(),
    reasons: z.array(z.string()).default([]),
    evidence: z.array(z.object({ label: z.string(), url: z.string().url() })).default([]),
    vettedAt: z.coerce.date(),
    vettedBy: z.enum(['config', 'modelo', 'humano']),
  }),
});

// Investigación detrás de una ficha: pruebas, fallos y razonamiento. La escribe Publish en
// src/content/investigaciones/DOMINIO.json junto a la ficha. Es opcional: no todas las fichas la tienen.
const investigaciones = defineCollection({
  loader: glob({
    pattern: '*.json',
    base: './src/content/investigaciones',
    generateId: ({ data }) => String(data.domain),
  }),
  schema: z.object({
    domain: z.string(),
    status: z.enum(outletStatuses),
    vettedAt: z.coerce.date(),
    vettedBy: z.enum(['config', 'modelo', 'humano']),
    // 3 a 6 frases que sopesan las pruebas por id (E1, E2...) y terminan con el veredicto.
    reasoning: z.string().default(''),
    evidence: z
      .array(
        z.object({
          id: z.string(),
          label: z.string(),
          url: z.string().url().optional(),
          // El propio medio lo dice de sí mismo.
          own: z.boolean().default(false),
          text: z.string().default(''),
        }),
      )
      .default([]),
    failures: z.array(z.string()).default([]),
  }),
});

// Cómo se hizo un briefing: lo escribe Publish en src/content/analisis/DAY.json.
const stance = z.enum(['confirma', 'matiza', 'contradice', 'no-aborda']).or(z.string());

const unit = z.object({
  topic: z.string(),
  pir: z.string(),
  pool: z.number().int().nonnegative().optional(),
  picked: z
    .array(
      z.object({
        title: z.string(),
        outlet: z.string().optional(),
        url: z.string().optional(),
        letter: z.string().optional(),
      }),
    )
    .default([]),
  gap: z.object({ query: z.string().optional(), reason: z.string().optional(), kind: z.string().optional() }).nullish(),
  analysis: z
    .object({
      title: z.string().optional(),
      bluf: z.string().optional(),
      facts: z
        .array(
          z.object({
            text: z.string(),
            quote: z.string().optional(),
            type: z.string().optional(),
            unverified: z.boolean().optional(),
          }),
        )
        .default([]),
      judgment: z.string().optional(),
      term: z.string().optional(),
      assumption: z.string().optional(),
      answer: z.object({ state: z.string(), text: z.string().optional() }).optional(),
    })
    .nullish(),
  lint: z.array(z.string()).default([]),
  contrast: z
    .array(
      z.object({
        fact: z.number().int().optional(),
        outlet: z.string(),
        stance,
        quote: z.string().optional(),
      }),
    )
    .default([]),
  redteam: z
    .object({
      headline: z.string().optional(),
      unsupported: z.string().optional(),
      verdict: z.string().optional(),
      alternative: z.string().optional(),
      missing: z.string().optional(),
    })
    .nullish(),
  // Segundos por fase.
  durations: z.record(z.string(), z.number()).default({}),
});

const analisis = defineCollection({
  loader: glob({
    pattern: '*.json',
    base: './src/content/analisis',
    generateId: ({ data }) => String(data.day),
  }),
  schema: z.object({
    day: z.string(),
    vetted: z
      .array(z.object({ domain: z.string(), status: z.enum(outletStatuses), reason: z.string().optional() }))
      .default([]),
    units: z.array(unit).default([]),
  }),
});

export const collections = { briefings, topics, medios, investigaciones, analisis };
