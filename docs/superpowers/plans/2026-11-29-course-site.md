# Course Site Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish the courses in this repo as a static Astro + Starlight site at
`https://blog.viaroost.com/engineering/<course>/<lesson-slug>/`, with the lesson contract enforced at
build time, Mermaid rendered to SVG, built-in search, generated social cards, and deploys to
Cloudflare from GitHub Actions.

**Architecture:** Course folders (`system-design/`, …) stay the source of truth. A sync script in
`site/` discovers every top-level folder holding a `CURRICULUM.md`, validates each lesson's
frontmatter against one Zod schema, and writes normalised copies into
`site/src/content/docs/engineering/<course>/` (git-ignored), where Starlight builds them. Mermaid
fences become `<pre class="mermaid">` in a remark step so Expressive Code never claims them, then
`rehype-mermaid` renders them to inline SVG with Playwright's Chromium. GitHub Actions builds (the
Cloudflare build image has no browser) and deploys `site/dist` to Cloudflare Workers static assets
with Wrangler.

**Tech Stack:** Node 24, Astro 7, Starlight 0.43, Zod (via `astro/zod`), rehype-mermaid + Playwright
Chromium, astro-og-canvas, Pagefind (bundled with Starlight), Wrangler 4, GitHub Actions,
`node:test` for tests (Node 24 runs `.ts` files natively by stripping types).

**Spec:** `docs/superpowers/specs/2026-11-29-course-site-design.md` — read it alongside this plan,
together with `AGENTS.md` (the lesson contract and the public-repo rules).

## Global Constraints

- Public repo. No personal data, no Roost internals (code, paths, hostnames, domains other than
  `blog.viaroost.com`, topology, service names, security controls, env vars, secrets, account ids).
  Secrets live only in GitHub Actions secrets.
- Lesson frontmatter is exactly the `AGENTS.md` § "Frontmatter" contract: `id` (string),
  `title`, `part` (integer), `level` (`beginner | intermediate | advanced`), `prerequisites`
  (string ids), `objectives` (non-empty list of strings), `status` (`draft | reviewed`),
  `last_verified` (date). Defined once, in `site/src/lesson-schema.ts`.
- Lesson files are `<course>/lessons/<id>-<slug>.md`; route is
  `/engineering/<course>/<slug>/`. The course landing page is `/engineering/<course>/`, built from
  `<course>/CURRICULUM.md`.
- Lessons appear in `CURRICULUM.md` order. Adding a course is adding a folder — no site code change.
- No client JavaScript is required to read a lesson. Diagrams are SVG in the HTML; drills are plain
  `<details>`.
- Site URL `https://blog.viaroost.com`. Production deploys from `main`; other branches get a preview.
  Never deploy to or through the Roost staging server.
- Every dependency pinned to an exact version (`npm install --save-exact`). Versions checked on
  2026-11-29: `astro` 7.4.13, `@astrojs/starlight` 0.43.2, `rehype-mermaid` 3.0.0, `playwright`
  1.65.1, `astro-og-canvas` 0.13.3, `wrangler` 4.169.1 (Previews need ≥ 4.136.3).
  `cloudflare/wrangler-action@v4`.
- **Free tier only.** Workers static-asset requests are free and unlimited (Cloudflare pricing page,
  checked 2026-11-29). Never set `run_worker_first`, never add a Worker script (`main`), never enable
  Workers Caching — each makes requests billable. GitHub Actions is free for this public repo.
- Neutral Starlight look. No Roost product branding.
- Git: commit only as each task's last step (the owner asked for this plan to be executed); never
  push until the owner says "push". **No `Co-Authored-By` trailer** (AGENTS.md overrides the default).
  Commit messages in plain English.

## Review Focus

1. **Lesson ids with two-digit minors** (`1.1` vs `1.10`, `2.1` vs `2.10`) — order follows the
   curriculum table, not string sort, and slugs never collide. Test in Task 2.
2. **Unquoted id in YAML** (`id: 2.7` parses as the number 2.7, and `id: 1.10` as 1.1) — must fail
   with a message telling the author to quote it, never silently become `"1.1"`. Test in Task 2.
3. **A broken Mermaid diagram** — the build fails naming the file; it never ships raw source or an
   empty box. Test in Task 4.
4. **Reader with JavaScript off or on slow 3G** — lesson text, SVG diagram and `<details>` answers all
   work. Test in Task 4 (no `<script>` needed for diagram) and Task 7 (Lighthouse).
5. **Card titles with long text or non-ASCII** (lesson 0.2's title contains `→`, curriculum uses
   `—`) — the card font must carry those glyphs and wrap long titles. Test in Task 6.

---

## File structure

```
.gitignore                         # node_modules, dist, .astro, generated docs, .private/
site/
  package.json                     # scripts: sync, dev, build, test, test:dist
  astro.config.mjs                 # site, Starlight, sidebar from generated courses.json, mermaid
  wrangler.jsonc                   # Workers static assets, custom domain, previews
  src/content.config.ts            # docs collection = docsSchema extended with lesson fields
  src/lesson-schema.ts             # THE contract schema (single definition)
  src/curriculum.ts                # parse CURRICULUM.md: title, ordered lesson ids
  src/remark-mermaid-pre.ts        # mermaid code fence -> <pre class="mermaid">
  src/route-data.ts                # Starlight route middleware: og:image / twitter meta
  src/pages/og/[...slug].png.ts    # astro-og-canvas card per page
  src/fonts/                       # OFL font files for cards (committed)
  scripts/sync-content.ts          # discover, validate, copy courses into src/content/docs
  src/generated/courses.json       # written by sync (git-ignored)
  src/content/docs/engineering/    # written by sync (git-ignored)
  tests/fixtures/                  # tiny fake course roots, good and broken
  tests/*.test.ts                  # unit tests (node:test)
  tests/dist.test.ts               # assertions on the built site
.github/workflows/deploy.yml       # build + test + deploy (production / preview)
system-design/lessons/0.2-how-to-answer-a-design-question.md
```

---

### Task 1: Repo and empty Starlight site that builds

**Files:**
- Create: `.gitignore`, `site/package.json`, `site/astro.config.mjs`, `site/src/content.config.ts`,
  `site/tests/smoke.test.ts`

**Interfaces:**
- Produces: `npm --prefix site run build` writes `site/dist/`; `npm --prefix site test` runs
  `node --test tests/*.test.ts` (excluding `dist.test.ts`); `npm --prefix site run test:dist` runs
  `node --test tests/dist.test.ts`.

- [ ] **Step 1: `git init` at repo root, default branch `main`.** Write `.gitignore` with
  `node_modules/`, `site/dist/`, `site/.astro/`, `site/src/content/docs/`,
  `site/src/generated/`, `.private/`, `.DS_Store`.
- [ ] **Step 2: Scaffold `site/`** — `npm init -y`, `"type": "module"`, `"engines": {"node": ">=24"}`,
  install `astro@7.4.13 @astrojs/starlight@0.43.2` with `--save-exact`. `astro.config.mjs`:
  `site: 'https://blog.viaroost.com'`, `starlight({ title: 'Engineering courses' })`.
  `content.config.ts`: the documented `docs` collection (`docsLoader()`, `docsSchema()`).
  Add one placeholder `src/content/docs/engineering/index.md` (`title: Engineering courses`) by hand
  for now — Task 3 replaces it with generated output.
- [ ] **Step 3: Write `tests/smoke.test.ts`** — asserts `dist/engineering/index.html` exists and
  contains `Engineering courses`. (Moves into `dist.test.ts` in Task 3.)
- [ ] **Step 4: Build and run** `npm --prefix site run build && node --test site/tests/smoke.test.ts`
  — expected: PASS.
- [ ] **Step 5: Commit** — `git add .gitignore site AGENTS.md CLAUDE.md system-design docs` →
  "Scaffold the course site with Astro and Starlight".

### Task 2: Lesson schema and curriculum parser

**Files:**
- Create: `site/src/lesson-schema.ts`, `site/src/curriculum.ts`, `site/tests/lesson-schema.test.ts`,
  `site/tests/curriculum.test.ts`

**Interfaces:**
- Produces:
  - `lessonSchema` — `z.object` with the eight contract fields; `id` is
    `z.string().regex(/^\d+\.\d+$/)`; `last_verified` is `z.coerce.date()`; `objectives` is
    `z.array(z.string().min(1)).min(1)`; `part` is `z.number().int().min(0)`.
  - `type Lesson = z.infer<typeof lessonSchema>`
  - `validateLesson(data: unknown, file: string, knownIds: Set<string>): Lesson` — throws
    `Error` whose message starts with the file path and lists every problem: Zod issues, a numeric
    `id` ("quote the id, e.g. id: \"2.7\""), prerequisites not in `knownIds`, and an id not in
    `knownIds`.
  - `parseCurriculum(markdown: string): { title: string; lessonIds: string[] }` — `title` is the
    first `# ` heading; `lessonIds` are first-column values of table rows matching
    `/^\|\s*(\d+\.\d+)\s*\|/m`, in document order. (Capstones `C1…` are not lessons yet and are
    excluded.)

- [ ] **Step 1: Write failing tests.**
  `curriculum.test.ts`: on the real `system-design/CURRICULUM.md`, `title` is
  `System Design — From First Principles to Any Interview`; `lessonIds[0] === '0.1'`;
  `lessonIds.indexOf('1.9') < lessonIds.indexOf('1.10')`; `'1.10'` and `'2.10'` present;
  no duplicates; no `C1`.
  `lesson-schema.test.ts`: a valid fixture object passes; `id: 2.7` (number) throws matching
  `/quote the id/`; `level: 'expert'` throws; `objectives: []` throws; prerequisite `'9.9'` throws
  matching `/unknown prerequisite 9\.9/`; message starts with the file path; prerequisite `'2.5'`
  (in curriculum, no lesson file yet) passes.
- [ ] **Step 2: Run** `node --test site/tests/curriculum.test.ts site/tests/lesson-schema.test.ts`
  — expected FAIL (modules missing).
- [ ] **Step 3: Implement both modules.** Check for a numeric `id` before Zod parsing so the
  message is the helpful one.
- [ ] **Step 4: Run tests** — expected PASS.
- [ ] **Step 5: Commit** — "Define the lesson contract schema and curriculum parser".

### Task 3: Content sync — discovery, validation, routes, order, sidebar

**Files:**
- Create: `site/scripts/sync-content.ts`, `site/tests/sync-content.test.ts`,
  `site/tests/fixtures/good/` (one course `demo/` with `CURRICULUM.md` listing `0.1`, `0.2`, `1.10`
  and two lessons), `site/tests/fixtures/broken/` (same course, one lesson with `level: expert`),
  `site/tests/dist.test.ts` (absorbs smoke test)
- Modify: `site/package.json` (scripts), `site/astro.config.mjs` (sidebar),
  `site/src/content.config.ts` (extend schema); delete hand-made `engineering/index.md`

**Interfaces:**
- Consumes: `parseCurriculum`, `validateLesson`, `lessonSchema` (Task 2).
- Produces:
  - `syncContent(opts: { root: string; outDocs: string; outCourses: string }): Course[]` where
    `type Course = { slug: string; title: string; lessons: { id: string; slug: string }[] }`.
    CLI: `node scripts/sync-content.ts [--root ..]`; exits 1 with the error message on any failure.
  - Course discovery: every direct child folder of `root` containing `CURRICULUM.md`, skipping
    `site`, `docs`, `node_modules` and dot-folders. Course slug = folder name.
  - Output per course in `<outDocs>/engineering/<course>/`:
    - `index.md` — `CURRICULUM.md` with its `# ` heading removed and frontmatter
      `title: <heading>`, `sidebar: { label: Curriculum, order: 0 }` added.
    - `<slug>.md` per lesson, slug = filename minus `<id>-` and `.md`; original frontmatter kept,
      plus `sidebar.order` = 1 + index of its id in `lessonIds`, `sidebar.label` = `"<id> <title>"`,
      and `description` = `"Part <part> · <course title>"` when absent.
  - `<outDocs>/index.md` — the site root `/`: title `Engineering courses`, one bullet per course
    linking `/engineering/<course>/` with its title and lesson count.
    The root never 404s. `/engineering/` redirects to `/` (Astro `redirects` in
    `astro.config.mjs`), so there is one course list, not two.
  - `outCourses` JSON: `Course[]`. `outDocs` is wiped before writing.
  - Failure cases (each throws, naming the file): invalid frontmatter (via `validateLesson`), file
    name id ≠ frontmatter `id`, lesson id absent from the curriculum, two lessons sharing an id or
    slug.

- [ ] **Step 1: Write failing tests** in `sync-content.test.ts` (outputs to a `mkdtemp` dir):
  good fixture → returns one course `demo` with lessons ordered `0.1, 0.2, 1.10`; files
  `engineering/demo/index.md` and each `<slug>.md` exist; `1.10`'s copy has `order: 3`;
  root `index.md` links `/engineering/demo/`. Broken fixture → throws matching
  `/level/` and the broken file's name. Renamed-file case (id `0.2` in a file named `0.3-x.md`)
  throws `/does not match/`.
- [ ] **Step 2: Run** `node --test site/tests/sync-content.test.ts` — expected FAIL.
- [ ] **Step 3: Implement `syncContent` and the CLI.** Use the `yaml` package (already a Starlight
  dependency; add it explicitly, pinned) to read and write frontmatter.
- [ ] **Step 4: Run tests** — expected PASS.
- [ ] **Step 5: Wire into the site.** `package.json` scripts: `"sync": "node scripts/sync-content.ts
  --root .."`, `"dev": "npm run sync && astro dev"`, `"build": "npm run sync && astro build"`.
  `content.config.ts`: `docsSchema({ extend: lessonSchema.partial() })` — the same schema object, so
  lesson fields are typed in pages; strict required-ness is enforced by sync for files under
  `lessons/`. `astro.config.mjs`: read `src/generated/courses.json` and build
  `sidebar: courses.map(c => ({ label: c.title, autogenerate: { directory: `engineering/${c.slug}` } }))`.
- [ ] **Step 6: Write `dist.test.ts`** (replacing `smoke.test.ts`): after a real build,
  `dist/engineering/system-design/index.html` exists and contains `Part 0 — Orientation`.
- [ ] **Step 7: Prove the build gate.** Run `npm --prefix site run build && npm --prefix site run
  test:dist` — PASS. Then `node site/scripts/sync-content.ts --root site/tests/fixtures/broken`
  — expected exit code 1 and the broken file named in stderr.
- [ ] **Step 8: Commit** — "Sync course folders into the site and enforce the lesson contract".

### Task 4: Mermaid rendered to SVG at build time

**Files:**
- Create: `site/src/remark-mermaid-pre.ts`, `site/tests/remark-mermaid-pre.test.ts`
- Modify: `site/astro.config.mjs`, `site/package.json`, `site/tests/dist.test.ts`

**Interfaces:**
- Produces: `remarkMermaidPre(): (tree: Root) => void` — replaces every mdast `code` node with
  `lang === 'mermaid'` by a node carrying `data.hName = 'pre'`,
  `data.hProperties = { className: ['mermaid'] }`, `data.hChildren = [{ type: 'text', value }]`.
  Remark runs before Expressive Code (a rehype step), so Expressive Code never sees the block.

- [ ] **Step 1: Failing unit test** — run `unified().use(remarkParse).use(remarkMermaidPre)
  .use(remarkRehype).use(rehypeStringify)` on a mermaid fence plus a `js` fence; output contains
  `<pre class="mermaid">flowchart LR` and the `js` fence still renders as `<code class="language-js">`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS.
- [ ] **Step 5: Wire it.** Install `rehype-mermaid@3.0.0 playwright@1.65.1` exact; run
  `npx playwright install chromium`. In `astro.config.mjs`:
  `markdown: { remarkPlugins: [remarkMermaidPre], rehypePlugins: [[rehypeMermaid, { strategy: 'inline-svg' }]] }`.
- [ ] **Step 6: Extend `dist.test.ts`**: the curriculum page (course map) contains `<svg` with
  `aria-roledescription="flowchart` and no `class="mermaid">flowchart` text; the page needs no
  `<script>` for the diagram (assert the SVG is inside the `<main>` HTML as served).
- [ ] **Step 7: Broken-diagram check** — temporarily add `flowchart LR\n A -->` to a fixture lesson,
  build against that fixture root (`node scripts/sync-content.ts --root tests/fixtures/good` then
  `astro build`), expect a non-zero exit naming the file; revert. Record the command in
  `site/README.md` under "Checks".
- [ ] **Step 8: Run** `npm --prefix site run build && npm --prefix site run test:dist` — PASS.
- [ ] **Step 9: Commit** — "Render Mermaid diagrams to inline SVG at build time".

### Task 5: Lesson 0.2 — how to answer any design question

**Files:**
- Create: `system-design/lessons/0.2-how-to-answer-a-design-question.md`
- Modify: `site/tests/dist.test.ts`

**Interfaces:**
- Consumes: the contract (`AGENTS.md`), the sync rules (Task 3), Mermaid (Task 4).
- Produces: route `/engineering/system-design/how-to-answer-a-design-question/`.

- [ ] **Step 1: Add failing dist assertions**: that page exists; contains an `<svg`; contains
  `<details>` with `<summary>Model answer</summary>` and `<summary>Rubric</summary>`; headings
  appear in contract order (`What breaks`, `Mental model`, `Diagram`, `Trade-offs`, `Drill`,
  `Exit test`, `Further reading`); its sidebar label is `0.2 …`.
- [ ] **Step 2: Write the lesson** to the `AGENTS.md` contract. Frontmatter: `id: "0.2"`, `part: 0`,
  `level: beginner`, `prerequisites: []`, `status: draft`, `last_verified: 2026-11-29`, verb
  objectives. Framework steps exactly as the curriculum names them: requirements → estimates → API →
  data → high-level → deep dive → failure modes. Diagram: a Mermaid flowchart of those steps with
  time budget. **Real case:** omit unless Roost has a genuine one (do not invent). Drill: one
  interview question with model answer and rubric, one hands-on exercise. Exit test: 3–5 questions.
  Further reading: primary sources only, each opened and checked today — no fact from memory.
- [ ] **Step 3: Build and run** `npm --prefix site run test:dist` — PASS.
- [ ] **Step 4: Public-repo review** — reread the lesson against `AGENTS.md` § "This repo is public";
  no Roost internals.
- [ ] **Step 5: Commit** — "Add lesson 0.2, the answering framework".

### Task 6: Social preview cards

**Files:**
- Create: `site/src/pages/og/[...slug].png.ts`, `site/src/route-data.ts`, `site/src/fonts/`
  (an OFL-licensed font with regular and bold weights that includes `→` and `—`, e.g. Inter; include
  its `OFL.txt`)
- Modify: `site/astro.config.mjs`, `site/package.json`, `site/tests/dist.test.ts`

**Interfaces:**
- Consumes: the `docs` collection (Task 3) with `title`, `part`, `description`.
- Produces:
  - Card URL for page id `<id>`: `/og/<id>.png`, 1200×630. Card text: title (wrapping), and
    `Part <part>` plus course title for lessons; `Engineering courses` for non-lesson pages.
  - `onRequest` route middleware (`defineRouteMiddleware` from `@astrojs/starlight/route-data`,
    registered via `starlight({ routeMiddleware: './src/route-data.ts' })`) that pushes
    `og:image`, `og:image:width` 1200, `og:image:height` 630, `og:image:alt` (the title) and
    `twitter:image` with an absolute URL built from `context.site`, and makes `twitter:card`
    `summary_large_image`.

- [ ] **Step 1: Failing dist assertions**: for the curriculum page and lesson 0.2, the HTML has
  `<meta property="og:image" content="https://blog.viaroost.com/og/…png">`; the referenced file
  exists in `dist/`; its PNG header reads 1200×630 (bytes 16–23 of the file); `twitter:card` is
  `summary_large_image`.
- [ ] **Step 2: Install `astro-og-canvas@0.13.3`** exact; implement the route with `OGImageRoute`
  over `getCollection('docs')`, fonts from `src/fonts/`, neutral dark background.
- [ ] **Step 3: Implement the middleware**; build; run `test:dist` — PASS.
- [ ] **Step 4: Glyph check** — open `dist/og/…/how-to-answer-a-design-question.png` and confirm `→`
  renders (no tofu box) and the title wraps inside the card. Note the result in the commit message.
- [ ] **Step 5: Commit** — "Generate a social preview card for every page".

### Task 7: Search, no-JS reading, mobile performance

**Files:**
- Modify: `site/tests/dist.test.ts`, `site/README.md`

- [ ] **Step 1: Dist assertions**: `dist/pagefind/pagefind-entry.json` exists and reports
  `page_count >= 3` (root, curriculum, lesson 0.2); lesson 0.2 HTML carries
  `data-pagefind-body`.
- [ ] **Step 2: Search check by hand** — `npm --prefix site run build && npx --prefix site astro
  preview`, search "deep dive", lesson 0.2 is a result.
- [ ] **Step 3: No-JS check** — in a browser with JavaScript disabled, lesson 0.2 shows text,
  diagram, and opening a `<details>` reveals the model answer.
- [ ] **Step 4: Lighthouse** — `npx lighthouse@13.6.0 http://localhost:4321/engineering/system-design/how-to-answer-a-design-question/
  --form-factor=mobile --only-categories=performance --quiet --output=json` against `astro preview`;
  performance ≥ 90. If below, fix the cause (usually SVG size or font loading) before moving on.
  Record score and date in `site/README.md`.
- [ ] **Step 5: Commit** — "Verify search, no-JavaScript reading and mobile performance".

### Task 8: Deploy — GitHub Actions to Cloudflare Workers

**Files:**
- Create: `site/wrangler.jsonc`, `.github/workflows/deploy.yml`
- Modify: `site/package.json` (add `wrangler@4.169.1` exact dev dependency), `site/README.md`

**Interfaces:**
- `wrangler.jsonc`: `name: "engineering-blog"`, `compatibility_date: "2026-11-29"`,
  `assets: { directory: "./dist", not_found_handling: "404-page" }`,
  `routes: [{ pattern: "blog.viaroost.com", custom_domain: true }]`, `preview_urls: true`,
  `previews: {}`.
- Workflow `deploy.yml`, on `push` to any branch and `pull_request`:
  1. `actions/checkout`, `actions/setup-node` (Node 24, npm cache on `site/package-lock.json`),
     `npm ci` in `site/`.
  2. `npx playwright install --with-deps chromium`.
  3. `npm test`, `npm run build`, `npm run test:dist` — any failure stops the deploy (this is the
     "broken frontmatter fails the deploy" gate).
  4. `cloudflare/wrangler-action@v4` with `workingDirectory: site`,
     `apiToken: ${{ secrets.CLOUDFLARE_API_TOKEN }}`, `accountId: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}`,
     `wranglerVersion: 4.169.1`, `command: deploy` when `github.ref == 'refs/heads/main'`, otherwise
     `command: preview`. Pull requests from forks skip step 4 (no secrets).

- [ ] **Step 1: Write both files.** Validate the workflow with `npx action-validator` or
  `actionlint` if available; validate wrangler config with `npx wrangler deploy --dry-run` in `site/`.
- [ ] **Step 2: Owner setup (owner does these; list them in `site/README.md`)** — the public GitHub
  repo `dakporhonor/engineering` already exists (created 2026-11-29, empty); create a Cloudflare API token scoped to "Workers Scripts:
  Edit" and the `viaroost.com` zone's "Workers Routes: Edit"; add `CLOUDFLARE_API_TOKEN` and
  `CLOUDFLARE_ACCOUNT_ID` as repository secrets; confirm no existing DNS record for
  `blog.viaroost.com`.
- [ ] **Step 3: Commit** — "Deploy the site to Cloudflare from GitHub Actions". Stop: pushing waits
  for the owner's "push".
- [ ] **Step 4: After the owner pushes** — verify, in order: the `main` run deploys and
  `https://blog.viaroost.com/engineering/system-design/` shows the curriculum; a push to a branch
  `try-preview` produces a preview URL in the run log; a branch with a broken lesson frontmatter
  fails at the build step and does not deploy; LinkedIn Post Inspector on the lesson 0.2 URL shows
  the generated card; Lighthouse mobile on the live lesson URL ≥ 90.

---

## Spec coverage

| Spec "Done when" | Task |
|---|---|
| Curriculum at `/engineering/system-design` | 3, 8 |
| Lesson 0.2 with SVG diagram, drill, in search | 4, 5, 7 |
| Broken frontmatter fails build locally and in deploy | 2, 3, 8 |
| `main` deploys, branch gets preview | 8 |
| Lighthouse mobile ≥ 90 | 7, 8 |
| LinkedIn preview card | 6, 8 |
