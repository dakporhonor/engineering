---
name: lesson-writer
description: Use when writing or revising a lesson or a capstone for any course in this repo — researches primary sources first, writes to the lesson contract in AGENTS.md, rewrites any Roost case as a public-safe pattern, and checks the result before handing it back.
---

# Lesson writer

Every lesson and capstone in this repo is written through these steps, in order. Skipping research
or the checks is not a shortcut — it is how a public portfolio ends up with a wrong fact or a leaked
internal under the owner's name.

The authority is `AGENTS.md` (the lesson contract, the public-repo rules, the writing standard) and
the course's `CURRICULUM.md` (what the lesson covers and where it sits). This skill does not restate
them — read them.

## 1. Locate the lesson

- Find the entry in `<course>/CURRICULUM.md`: its id, title, the real case named in its row, and,
  for a capstone, its level, core principle, interview signals, "unlocks after" lesson and whether
  it has a slice.
- Read every prerequisite lesson that already exists. Use their terms; one concept, one word.
- Write the objectives first — what the reader can DO afterwards, as verbs. Everything else serves
  them. If an objective cannot be tested in the exit test, rewrite it.

## 2. Research before writing

- **Primary sources only for facts:** papers, official documentation, specifications, and the
  engineering blogs of the company that built the system. Secondary explainers may guide you to a
  source; they are never the source.
- Record each fact you will use with its source URL and the date checked, in
  `.private/research/<id>.md` (git-ignored). A fact with no source does not go in the lesson.
- **Volatile facts** — model prices, context windows, library versions, cloud limits, benchmark
  numbers — are written with their date in the lesson text.
- Check the industry view, not one source: when practitioners disagree (say, on fan-out strategy),
  the lesson states the disagreement and the trade-off, not a winner.
- If a fact cannot be confirmed, leave it out or mark it as unverified in the text.

## 3. Find the real case (only when the curriculum names one)

- Roost has many subsystems (scheduling, payments and money, messaging, the AI agent, metrics,
  records); use whichever one really met this concept.
- Read the Roost repo read-only — its `product-development/` design and core-domain docs and the
  app `AGENTS.md` files — to understand what problem was met and why it was solved that way.
- Rewrite it as a pattern: the problem, the design choice, the trade-off, what would change at
  larger scale. Never paste from Roost.
- Apply every rule in `AGENTS.md` § "This repo is public". When in doubt, describe it generically.
- Be honest about scale. If Roost runs it on one node or one region, say so.
- No real case in the curriculum row → omit the Real case section. Never invent one.

## 4. Draft

### Voice — write it in the owner's voice from the first draft

Read `.private/voice.md` before drafting (if it is missing, use the fallback register in
`lesson-review` § 0, and say so). Draft to the shape in `lesson-review` § 2, "What an enjoyable
lesson is": open on a moment, turn each section on a real question, carry one example through,
short sentences, every claim sourced. `lesson-review` then polishes; it should not have to rewrite.

### A lesson

Frontmatter and the sections exactly as `AGENTS.md` § "The lesson contract" defines them, in
order: What breaks, Mental model, Diagram, Real case, Trade-offs, In the interview, Drill, Exit
test, Summary, Further reading. File: `<course>/lessons/<id>-<slug>.md`.

- **Deep dives** follow `AGENTS.md` § "Deep dives and length": the life of one request, message or
  page, step by step; each option ends with "Say it in the room" and "Reach for it when … Not
  when …". Hold the course's teaching length.
- **In the interview**: time budget, signal words, how candidates fail and what each level shows
  are this course's view unless a source says so; never present them as survey facts.

- **What breaks** starts from a system that works and pushes it until it fails. The concept enters
  as the fix.
- **Code** follows `AGENTS.md` § "Code": application logic always in TypeScript and Python as
  `code-tabs` (FastAPI and NestJS for endpoints), SQL for data, curl for the wire. Run both
  versions before handing back; they must do the same thing.
- **Plain language first** (`AGENTS.md` Writing standard): explain the idea in plain words, then
  name it; name a term only if an interviewer expects it; one new term per sentence at most.
- **Key terms** (at most about 15) go in a `:::note[Key terms]` box right after What breaks (format in `AGENTS.md`):
  every technical term the lesson uses, one plain sentence each, in the order the lesson uses them.
  The reader is a frontend or self-taught engineer learning to speak the language in interviews.
  Each definition is checked against the sources like any other fact.
- **Diagram** is Mermaid source in a `mermaid` fence. One diagram that shows the mechanism beats
  three that show boxes. Draw it horizontal (`flowchart LR`; `direction LR` for an ER diagram)
  unless that cannot be read. Keep each diagram readable in a ~600 px column: short labels broken
  with `<br/>`, at most about four boxes across. When it is too wide, shorten labels or group
  nodes into subgraph columns (`subgraph … direction TB` inside a `flowchart LR`) so it stays one
  diagram. Slides (`<div class="slides">`, format in `site/README.md`) are only for a build-up:
  the simple case first, each next slide adding a layer to the one before. After the build, a diagram wider than about 860 px
  scrolls sideways; treat that as a sign to split it.
- **Drills**: at least two interview questions and one hands-on exercise. The first question tests
  the cold answer; the second is a follow-up, redirect or twist on it. Each question uses the
  `<details>` format with a model answer and a rubric with points.
- **Exit test**: three to five questions answerable cold, each tied to an objective.
- Plain, simple technical English the reader could say aloud in an interview. Define each term on
  first use.

### A capstone

Same frontmatter (`id` is the capstone id, e.g. `"C4"`; `part: 5`; `level` from its table;
`prerequisites` include its "unlocks after" lesson). Body follows the eight steps in
`CURRICULUM.md` Part 5 § "How every capstone runs":

1. **Prompt** — the problem as an interviewer states it, no hints.
2. **Spot the pattern** — signals and principle, inside `<details>` so the cold attempt stays cold.
3. **Guided pass** — one checkpoint question per framework step, each hint in its own `<details>`.
4. **Reference design** — inside `<details>`, walked in this order: requirements → core entities →
   API → high-level design (Mermaid) → data model → deep dives → final architecture (Mermaid) →
   what each level shows (mid / senior / staff). Each deep dive offers numbered approaches, one
   marked *(Preferred)* with the reason.
5. **Diff** — the prompt asking for three misses and why each matters.
6. **Twists** — three follow-ups, each answer in `<details>`.
7. **Build a slice** — only when the curriculum marks it: the mechanism to implement, its interface
   and the tests that prove it. No solution code.
8. **Rubric** — the nine rubric areas from `CURRICULUM.md`, with points.

Write them to `<course>/capstones/<id>-<slug>.md`; the site publishes them beside the lessons,
with the same draft banner until `status: reviewed`.

## 5. Check before handing back

All must pass; report each result.

- [ ] **Public-repo scan** — search the file for anything on the `AGENTS.md` ban list, in two passes:
      - Internal names: `rg -n -i -f .private/public-scan.txt <file>`. The patterns name private
        systems, so they live only in that git-ignored file. If it is missing, stop and ask the
        owner for it; never write those patterns into a committed file.
      - Generic: `rg -n '\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b' <file>` (environment-variable names; case
        sensitive, so snake_case fields such as `last_verified` do not match) and
        `rg -n 'https?://' <file>` (every link is public and meant to be there).
      Every hit is removed or justified to the owner.
- [ ] **Contract and build** — `cd site && npm run build` passes. It validates the frontmatter and
      renders the Mermaid; a failure is fixed, never worked around.
- [ ] **Sources** — every fact traces to `.private/research/<id>.md`, and Further reading lists the
      primary sources.
- [ ] **Objectives** — every objective is tested by the exit test or a drill.
- [ ] **Length** — `wc -w` on the teaching part (What breaks through In the interview) is within the
      course's target in `AGENTS.md` § "Deep dives and length".
- [ ] **Honesty** — no claim of experience, scale or production use that is not true.

## 6. Hand back

- Set `status: draft` and `last_verified` to today.
- Name the voice version used (the version line of `.private/voice.md`, or "fallback register").
- Next step is `lesson-review`; say so.
- Tell the owner what the lesson covers, the sources leaned on most, any fact left out as
  unverified, and the check results.
- `status: reviewed` is set only after the owner has read it. Commit only when asked.
