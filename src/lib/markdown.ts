import { answerLabel, answerState, headlineOf, kindLabel, longDate, splitSections, statusLabel, type Briefing, type Section } from './brief';

// Versión en texto plano del briefing, para "Ver como Markdown" y "Copiar para LLM".
export function toMarkdown(b: Briefing): string {
  const d = b.data;
  const out: string[] = [
    `# ${headlineOf(b)}`,
    '',
    `Fecha: ${longDate(d.date)} · Corte: ${d.cutoff} · Ventana: ${d.window} · Créditos: ${d.credits}`,
    '',
    '## Resumen',
    '',
    ...(d.text?.length ? d.text.flatMap((p) => [p, '']) : [...d.summary.map((s) => `- ${s}`), '']),
  ];
  if (d.watch) out.push(`Vigilar hoy: ${d.watch}`, '');

  d.topics.forEach((t, i) => {
    out.push(`## ${i + 1}. ${t.name} — ${t.delta} · ${statusLabel[t.status]}`, '');
    const { news, quiet } = splitSections(t);
    for (const s of news) section(out, s, t.sections.length > 1 || Boolean(s.pir));
    if (news.length && quiet.length) {
      out.push(`Sin novedad: ${quiet.map((q) => `${q.pir ?? ''} ${q.label ?? ''}`.trim()).join(', ')}`, '');
    }
  });

  out.push('## Preguntas (PIR)', '');
  for (const q of d.questions) {
    out.push(`- ${q.id} ${q.question}`, `  ${answerLabel[answerState(q)]}: ${q.answer}`);
  }
  out.push('');

  return out.join('\n');
}

// Una sección con novedad. Con PIR: "### P2 · Corrupción — titular".
function section(out: string[], s: Section, titled: boolean) {
  if (titled && s.pir) {
    out.push(`### ${s.pir} · ${s.label ?? s.pir}${s.headline ? ` — ${s.headline}` : ''}`, '');
  } else if (s.headline) {
    out.push(`**${s.headline}**`, '');
  }
  if (s.confidence) out.push(`Confianza ${s.confidence}: ${s.confidenceWhy ?? ''}`, '');
  if (s.context) out.push(`Contexto. ${s.context}`, '');
  if (s.bluf) out.push(`BLUF. ${s.bluf}`, '');
  for (const p of s.points) {
    const extra = [
      p.ref && `[${p.ref}]`,
      p.grade,
      p.confirmedBy.length && `confirman: ${p.confirmedBy.join(', ')}`,
      p.nuance && `matiza ${p.nuance.outlet}${p.nuance.note ? `: ${p.nuance.note}` : ''}`,
      p.probability && `${p.probability}, plazo: ${p.deadline}`,
    ].filter(Boolean);
    out.push(`- ${kindLabel[p.kind]}: ${p.text}${extra.length ? ` (${extra.join(' · ')})` : ''}`);
  }
  if (s.why) out.push('', `Por qué importa. ${s.why}`);
  if (s.gaps) out.push('', `Sesgo/gaps: ${s.gaps}`);
  for (const c of s.cites) {
    out.push(`[${c.n}] ${c.outlet}: «${c.quote}»${c.url ? ` ${c.url}` : ''}`);
    for (const e of c.echoes) out.push(`  - ${e.outlet}, ${e.verb}: «${e.quote}»${e.url ? ` ${e.url}` : ''}`);
  }
  out.push('');
}
