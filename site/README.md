# Course site

Astro + Starlight site that publishes the course folders in this repo at
`https://blog.viaroost.com`. Course content lives in the course folders (`system-design/`, …);
this folder holds only the site.

## Run it

```sh
cd site
npm ci
npx playwright install chromium   # once — renders Mermaid diagrams to SVG at build time
npm run dev                        # http://localhost:4321
npm run build                      # writes dist/
```

`npm run dev` and `npm run build` first run `npm run sync`, which copies every course folder that
holds a `CURRICULUM.md` into `src/content/docs/` (git-ignored). Edits inside a course folder show
up after restarting `npm run dev`.

## What the build enforces

- **The lesson contract.** `scripts/sync-content.ts` validates every lesson's frontmatter against
  `src/lesson-schema.ts` (the contract in `AGENTS.md`) and stops on the first broken lesson,
  naming the file. A failed sync keeps the last good content.
- **Diagrams.** Every `mermaid` fence is rendered to inline SVG. A diagram with a syntax error
  stops the build and names the synced file (`src/content/docs/engineering/<course>/<slug>.md`).

## Checks

No automated tests yet. To see the gates fail on purpose:

- Broken frontmatter: set `level: expert` in any lesson, then `npm run sync` — exits 1 naming the
  lesson file.
- Broken diagram: end a `mermaid` fence with `A -->`, then `npm run build` — exits 1 with
  "Parse error" naming the file.
- Search: `npm run build && npm run preview`, open search, type "deep dive" — lesson 0.2 is the
  first result.
- No JavaScript: disable JavaScript in the browser and open lesson 0.2 — text, the diagram and
  every `<details>` answer still work.
- Mobile performance: with `npm run preview` running,
  `npx lighthouse@13.6.0 http://localhost:4321/engineering/system-design/how-to-answer-a-design-question/ --form-factor=mobile --only-categories=performance`.

## Results

| Date | Check | Result |
|------|-------|--------|
| 2026-11-29 | Lighthouse mobile performance, lesson 0.2, local preview (simulated throttling) | 100 — FCP 1.4 s, LCP 1.4 s, TBT 0 ms, CLS 0 |
| 2026-11-29 | Search "deep dive" | lesson 0.2 first, then the curriculum |
| 2026-11-29 | JavaScript off, 390 px wide | diagram visible, model answer opens |
