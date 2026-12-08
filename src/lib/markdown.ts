import { answeredLabel, kindLabel, stamp, statusLabel, type Briefing } from './brief';

// Versión en texto plano del briefing, para "Ver como Markdown" y "Copiar para LLM".
export function toMarkdown(b: Briefing): string {
  const d = b.data;
  const out: string[] = [
    `# ${d.title}`,
    '',
    `Fecha: ${stamp(d.date)} · Corte: ${d.cutoff} · Ventana: ${d.window} · Créditos: ${d.credits}`,
    '',
    '## Resumen',
    '',
    ...d.summary.map((s) => `- ${s}`),
    '',
  ];
  if (d.watch) out.push(`Vigilar hoy: ${d.watch}`, '');

  for (const t of d.topics) {
    out.push(`## ${t.name} — ${t.delta} · ${statusLabel[t.status]}`, '');
    if (t.headline) out.push(`**${t.headline}**`, '');
    if (t.confidence) out.push(`Confianza ${t.confidence}: ${t.confidenceWhy ?? ''}`, '');
    if (t.context) out.push(`Contexto. ${t.context}`, '');
    if (t.bluf) out.push(`BLUF. ${t.bluf}`, '');
    for (const p of t.points) {
      const extra = [
        p.ref && `[${p.ref}]`,
        p.grade,
        p.confirmedBy.length && `confirman: ${p.confirmedBy.join(', ')}`,
        p.nuance && `matiza ${p.nuance.outlet}${p.nuance.note ? `: ${p.nuance.note}` : ''}`,
        p.probability && `${p.probability}, plazo: ${p.deadline}`,
      ].filter(Boolean);
      out.push(`- ${kindLabel[p.kind]}: ${p.text}${extra.length ? ` (${extra.join(' · ')})` : ''}`);
    }
    if (t.why) out.push('', `Por qué importa. ${t.why}`);
    if (t.gaps) out.push('', `Sesgo/gaps: ${t.gaps}`);
    for (const c of t.cites) {
      out.push(`[${c.n}] ${c.outlet}: «${c.quote}»${c.url ? ` ${c.url}` : ''}`);
      for (const e of c.echoes) out.push(`  - ${e.outlet}, ${e.verb}: «${e.quote}»${e.url ? ` ${e.url}` : ''}`);
    }
    out.push('');
  }

  out.push('## Preguntas (PIR)', '');
  for (const q of d.questions) {
    out.push(`- ${q.id} ${q.question}`, `  ${answeredLabel(q.answered)}: ${q.answer}`);
  }
  out.push('');

  return out.join('\n');
}
