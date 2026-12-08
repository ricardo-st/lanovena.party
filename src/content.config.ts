import { defineCollection } from 'astro:content';
import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Importancia de un topic en el briefing. No va en los datos: la calcula src/lib/brief.ts.
export const statuses = ['sin-novedad', 'ligera', 'importante'] as const;
export const confidences = ['alta', 'media', 'baja'] as const;
export const answerStates = ['respondida', 'parcial', 'sin-respuesta'] as const;

// Medio que repite, confirma o matiza la cita original.
const echo = z.object({
  outlet: z.string(),
  verb: z.enum(['confirma', 'matiza', 'reproduce']),
  quote: z.string(),
  note: z.string().optional(),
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

// Lo que el informe dice de un topic. Nombre, icono y PIR están en topics.yaml.
const topic = z.object({
  id: z.string(),
  delta: z.enum(['NUEVO', 'ACTUALIZADO', 'REVISADO', 'REVERTIDO', 'SIN CAMBIOS', 'NO DISPONIBLE']),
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
});

// Respuesta del informe a una PIR de topics.yaml. Cada PIR tiene una en cada informe,
// aunque sea "Nada en la ventana": src/lib/brief.ts lo comprueba.
const answer = z.object({
  pir: z.string(),
  state: z.enum(answerStates),
  answer: z.string(),
  confidence: z.enum(confidences).optional(),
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
    // Una frase para el índice.
    lede: z.string(),
    summary: z.array(z.string()),
    watch: z.string().optional(),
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
    pirs: z.array(
      z.object({
        id: z.string(),
        priority: z.enum(['alta', 'media']),
        question: z.string(),
      }),
    ),
  }),
});

export const collections = { briefings, topics };
