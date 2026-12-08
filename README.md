# elbrief

Web estática (Astro) con los briefings diarios. Estilo de stripe.dev/blog, sin la barra de navegación.

```sh
pnpm install
pnpm dev      # http://localhost:4321
pnpm build    # sale en dist/
```

## Contenido

Un fichero por briefing en `src/content/briefings/AAAA-MM-DD.md`. El esquema está en
`src/content.config.ts`:

- frontmatter: metadata del informe (`date`, `cutoff`, `window`, `run`, `credits`, `model`...),
  `summary[]`, `topics[]` y `questions[]`.
- topic: `delta`, `confidence`,
  `context`, `bluf`, `points[]` (hecho, juicio, asunción, sin juicio, con código Admiralty y `[n]`),
  `why`, `gaps`, `cites[]` con su contraste y `background[]`.
- questions: una por PIR, y cada una lleva `answer` en cada informe (aunque sea "Nada en la ventana").
- el cuerpo Markdown, si lo hay, se añade a la pestaña Resumen.

`2026-12-08.md` es el informe real de la prueba del 8/12 a las 16:03 (`sucio/informe-2026-12-08-1603`).
Las respuestas a las PIR están escritas a mano: el workflow aún no las genera.

## Importancia

No va en los datos: la calcula `src/lib/brief.ts`. Como mucho un topic `importante` por informe
(si todo es importante, nada lo es). Candidato: hay novedad, confianza media o alta, y responde
una PIR de prioridad alta. Gana la confianza más alta y, a igualdad, la mayor parte de hechos
confirmados por otra fuente. El resto con novedad es `ligera`; sin hechos, `sin-novedad`.

## Páginas

- `/`: índice con filtros año → mes → semana y por estado, y una rejilla topic × día.
- `/briefings/<fecha>/`: metadata a la izquierda; pestañas Resumen y una por topic; las PIR en un
  desplegable al final. Atajos: `R`, `1`–`9`, `P` (PIR), `J`/`K` (anterior/siguiente), `Esc` (índice).
  `#<topic>` abre esa pestaña y `#pir` el desplegable.
- `[C] Configurar` (en las dos páginas): el lector oculta topics, o con "Ocultar este topic" en la
  pestaña. Se guarda en `localStorage` (`elbrief.hiddenTopics`); los ocultos salen al final y en gris.
- `/briefings/<fecha>.md`: el briefing en Markdown (lo usa "Copiar para LLM").

## Fuentes

Söhne tiene licencia y no está en el repo. Ver `public/fonts/README.md`. Sin ella se usa Inter e IBM Plex Mono.
