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
holds a `CURRICULUM.md` into `src/content/docs/` (git-ignored). While `npm run dev` runs, a
watcher re-syncs on every change to a course folder, so edits show up in the browser within
seconds; a broken lesson is reported in the terminal and the last good content stays. A new
course folder needs a restart, because the sidebar is read when the server starts. `npm run dev`
clears Astro's content cache (`--force`) so pages are never served from a stale render.

## What the build enforces

- **The lesson contract.** `scripts/sync-content.ts` validates every lesson's frontmatter against
  `src/lesson-schema.ts` (the contract in `AGENTS.md`) and stops on the first broken lesson,
  naming the file. A failed sync keeps the last good content.
- **Diagrams.** Every `mermaid` fence is rendered to inline SVG. A diagram with a syntax error
  stops the build and names the synced file (`src/content/docs/engineering/<course>/<slug>.md`).

## Diagrams

Every `mermaid` block renders to inline SVG on a light panel. A diagram never shrinks below 70% of
its natural size; a wider one scrolls sideways inside its own frame (`src/rehype-diagram-frame.ts`).
Draw diagrams horizontal and small; when one is too wide, group nodes into subgraph columns
(`subgraph … direction TB` inside `flowchart LR`) rather than splitting it. Slides are only for a
build-up — the simple case first, each next slide adding a layer. Each slide gets ‹ › links and a
"2 / 3" counter (`src/remark-slides.ts`), plain links, so they work without JavaScript:

````markdown
<div class="slides">

```mermaid
---
title: "1 · First step"
---
flowchart LR
  A --> B
```

```mermaid
---
title: "2 · Next step"
---
flowchart LR
  B --> C
```

</div>
````

The blank lines around each block matter: without them the fences are not read as Markdown.

## Code tabs

Application code is shown in TypeScript and Python as tabs (`src/remark-code-tabs.ts`), built from
radio buttons and CSS so they switch without JavaScript. Wrap the blocks in
`<div class="code-tabs">` … `</div>` with blank lines around each fence, as for slides. A tab is
labelled from its fence language (`ts` → TypeScript, `python` → Python).

## Reading time

Each lesson shows "About N min read" under its title. The sync step works it out from the prose
(code and diagrams left out) at 200 words a minute, so it is never written by hand
(`readMinutes` in `scripts/sync-content.ts`, shown by `src/components/PageTitle.astro`).

## Drafts

A lesson with `status: draft` is published with a banner saying it has not been reviewed, and a
`noindex` tag so search engines leave it out. Set `status: reviewed` (after reading it) and both go
on the next deploy.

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

## Deploy

GitHub Actions (`.github/workflows/deploy.yml`) builds on every push, because Cloudflare's build
image has no browser for diagram rendering, then deploys `dist/` to Cloudflare Workers static
assets with the Wrangler pinned in `package.json`:

- push to `main` → `wrangler deploy` → `https://blog.viaroost.com`
- push to any other branch → `wrangler preview --name <branch>` → a preview URL in the run log
- a lesson that breaks the contract or a diagram that does not parse fails the build, so nothing
  deploys

Cost: static-asset requests on Workers are free and unlimited (Cloudflare pricing, checked
2026-11-29). `wrangler.jsonc` has no Worker script; keep it that way.

### One-time setup (owner)

1. Cloudflare dashboard → My Profile → API Tokens → create a token from the "Edit Cloudflare
   Workers" template, limited to your account and the `viaroost.com` zone.
2. GitHub → this repo → Settings → Secrets and variables → Actions → add `CLOUDFLARE_API_TOKEN`
   (the token) and `CLOUDFLARE_ACCOUNT_ID` (from the Cloudflare dashboard's account home).
3. Make sure no DNS record exists for `blog.viaroost.com`; the first deploy creates it.
