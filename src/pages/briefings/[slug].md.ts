import type { APIRoute, GetStaticPaths } from 'astro';
import { allBriefings, type Briefing } from '../../lib/brief';
import { toMarkdown } from '../../lib/markdown';

export const getStaticPaths = (async () => {
  const briefings = await allBriefings();
  return briefings.map((b) => ({ params: { slug: b.id }, props: { briefing: b } }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) =>
  new Response(toMarkdown((props as { briefing: Briefing }).briefing), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
