# Course site — design

Date: 2026-11-29 · Status: awaiting approval

## Intent

Publish the engineering courses in this repo as a public, blog-style site at
`https://blog.viaroost.com`. The first course is system design. The site is part of the owner's
preparation for full-stack AI engineer interviews and doubles as a public portfolio: it shows the
ability to explain systems, including the one they built (Roost), in simple technical terms.

The site starts static and evolves: light interaction (stage 2), then an AI tutor that reads the
lessons (stage 3). See `AGENTS.md` § "How the project evolves".

## Goals

- Lessons written to the contract in `AGENTS.md` render as readable pages with Mermaid diagrams,
  revealable model answers and rubrics.
- The build **rejects a lesson whose frontmatter breaks the contract** — the contract is enforced,
  not remembered.
- Each course's `CURRICULUM.md` is that course's landing page; lessons appear in curriculum order.
- Fast on a slow mobile network: static HTML, no client JavaScript needed to read a lesson.
- Full-text search across lessons.
- Adding a course means adding a folder, not changing site code.
- Deploying never uses the Roost staging server.
- **Every page has a social preview card** (Open Graph / X card image), generated at build time
  from the lesson's title and part, so a link shared on LinkedIn or X shows a clean card instead
  of a bare URL.
- **Every lesson and capstone is written through the `lesson-writer` skill**
  (`.claude/skills/lesson-writer/SKILL.md`): research primary sources first, write to the
  contract, rewrite Roost cases as public-safe patterns, check before handing back. Lesson 0.2 is
  its first use.

## Non-goals (this stage)

- Quizzes, progress tracking, accounts, comments, analytics.
- The AI tutor, or any server-side code.
- Writing all lessons. The site launches with the curriculum page and one lesson (0.2, the
  answering framework) that proves the contract end to end.

## Anti-goals

- Leaking Roost internals. The public-repo rules in `AGENTS.md` apply to every page.
- A heavy client bundle, or diagrams that need a script to appear.
- A site shell that takes longer to build than the first lessons.

## Approaches considered

| Option | Trade-off | Verdict |
|--------|-----------|---------|
| **Astro + Starlight** | Schema-checked frontmatter (content collections), static by default, built-in search and sidebar, React islands for stage 2. Cost: a new, small framework. | **Chosen** |
| Docusaurus | Mature, Mermaid built in. Cost: heavier bundle, frontmatter not schema-checked. | Rejected |
| Next.js + MDX | Same stack as Roost, most flexible for a tutor. Cost: weeks building docs chrome before content. | Rejected |
| MkDocs Material | Excellent docs. Cost: Python stack, so stage-2 components mean switching. | Rejected |

| Hosting | Trade-off | Verdict |
|---------|-----------|---------|
| **Cloudflare (static hosting)** | Free, global CDN, deploy on push, preview per branch, zero load on our server; the `viaroost.com` DNS zone is already on Cloudflare. Cost: one more dashboard and account dependency. | **Chosen** (owner's call) |
| Roost staging server | Same deploy flow as Roost. Cost: server resources, devops changes, staging deploys coupled to course updates. | Rejected |

## Decisions

- **Repo:** `dakporhonor/engineering`, public. Course content in course folders
  (`system-design/CURRICULUM.md`, `system-design/lessons/<id>-<slug>.md`); the site app in `site/`,
  loading content from the course folders.
- **Routes:** `blog.viaroost.com/engineering/<course>/<lesson-slug>`. The `/engineering` prefix
  leaves room for other kinds of posts on the same blog later.
- **Content schema:** the frontmatter in `AGENTS.md` § "Frontmatter" is defined once as the
  collection schema; the build fails on a missing or wrongly typed field or an unknown
  prerequisite id.
- **Diagrams:** rendered to SVG at build time.
- **Drills:** plain `<details>` blocks, as `AGENTS.md` specifies — no custom components yet.
- **Search:** Starlight's built-in search.
- **Hosting:** Cloudflare, custom domain `blog.viaroost.com`, production deploys from `main`,
  preview deploys from other branches.
- **Brand:** neutral, readable defaults. Not the Roost product design system — this is a personal
  course, not the product.

## Left to the builder

- Whether Cloudflare Pages or Workers static assets is Cloudflare's current recommendation for a new
  static site — check Cloudflare's docs at build time and use it.
- Whether build-time Mermaid rendering runs inside Cloudflare's build environment (it typically
  needs a headless browser). If not, build in GitHub Actions (free for public repos) and deploy the
  output with Cloudflare's CLI.
- Exact package versions, pinned.

## Done when

- `blog.viaroost.com/engineering/system-design` shows the curriculum.
- Lesson 0.2 renders with a diagram as SVG, a drill with revealable answer and rubric, and appears in
  search.
- Lesson 0.2 was written through the `lesson-writer` skill, and its check results (public-repo scan,
  build, sources) are reported.
- A lesson with broken frontmatter fails the build, locally and in the deploy.
- A push to `main` deploys; a push to another branch gets a preview URL.
- Lighthouse performance on mobile is 90 or above for a lesson page.
- Sharing a lesson URL on LinkedIn shows its generated preview card (checked with LinkedIn's Post
  Inspector).
