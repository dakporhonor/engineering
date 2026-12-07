# AGENTS.md — engineering courses

**Read this before writing a lesson, running a session or touching the site.**

## What this repo is

Self-paced engineering courses, published as a blog-style site. One folder per course; the site's
routes mirror the folders.

| Course | Folder | State |
|--------|--------|-------|
| System design — first principles to any interview | `system-design/` | curriculum written, lessons in progress |
| Frontend design — interview ready in an hour | `frontend-design/` | curriculum written, lessons in progress |

Each course folder holds its own `CURRICULUM.md` (the syllabus and the single source of truth for
lesson order) and its lessons. A new course is a new folder with the same shape.

## This repo is public

Everything committed here is readable by anyone, including future interviewers. Therefore:

- **No personal data.** No learner names, scores, session notes, job-search details or anything
  said about people. Progress and session notes live in `.private/` (git-ignored) and never leave it.
- **Roost cases are patterns, never internals.** Roost is a private production system used as the
  running example. A case may describe the problem, the design and the trade-off. It may NOT
  include: source code, file paths, hostnames, domains, network or proxy topology, service names,
  security controls or guard details, environment variables, secrets, provider account details, or
  anything that maps the attack surface. When unsure, describe the pattern generically.
- **Write cases from Roost's own docs, then rewrite them.** The Roost repo's
  `product-development/` and app `AGENTS.md` files explain why things were built the way they were.
  Read them for accuracy; never paste from them.

## The lesson contract

Every lesson is one Markdown file that a reader and, later, a machine can both use. The structure
below is the contract a future AI tutor will read — keep it exact.

### Frontmatter

```yaml
---
id: "2.7"                      # matches CURRICULUM.md
title: Concurrency control
part: 2
level: intermediate            # beginner | intermediate | advanced
prerequisites: ["1.5", "2.5"]  # lesson ids
objectives:                    # what the reader can do afterwards, as verbs
  - Explain why two concurrent bookings can both succeed
  - Choose between optimistic and pessimistic locking for a given workload
status: draft                  # draft | reviewed
last_verified: 2026-11-29      # date facts and sources were last checked
---
```

### Sections, in this order

1. **What breaks** — the concrete failure that makes the concept necessary, and why it matters in
   system design. Short: about 150–250 words, one problem, no detours.
   **Key terms box** — right after What breaks, a `:::note[Key terms]` box (format below) defining
   every technical term the lesson uses, one plain sentence each, the way you would say it in an
   interview. It is the reader's vocabulary for the topic; the text still defines a term where it
   first appears.
2. **Mental model** — one sentence or picture the reader can hold in their head, then one line
   of scope: what the lesson makes the reader able to do in the room, and what it does not.
3. **Diagram** — Mermaid source in a fenced `mermaid` block. Never an image of a diagram.
   Horizontal by default (`flowchart LR`, `direction LR`), unless the shape makes that unreadable.
   A diagram must stay readable in a ~600 px column: when it would not, shorten labels or group
   nodes into subgraph columns so it still reads left to right as one diagram. Use slides
   (`<div class="slides">`, one titled `mermaid` block per slide; see `site/README.md`) only for a
   build-up: slide 1 is the simple case and each next slide adds a layer to the one before. Never
   cut one diagram into parts just because it is wide.
4. **Real case** — how Roost met this problem, written as a pattern (see the rules above). Omit the
   section, do not invent one, when Roost has no real case.
5. **Trade-offs** — each one a short "X or Y?": what you gain, what it costs, and when you would
   choose the other. Two to four sentences each; no detail the choice does not depend on.
6. **In the interview** — how the topic plays out in the room, in the format below: time budget,
   signal words, how candidates fail, what each level shows.
7. **Drill** — at least two interview questions and one hands-on exercise, in the format below.
   The first tests the cold answer; the second tests a follow-up, redirect or twist, the way a
   real interviewer pushes past the first answer.
8. **Exit test** — three to five questions the reader should answer cold, without notes.
9. **Summary** — a checklist to revise from: five to eight lines, each one thing the reader can now
   say or do.
10. **Further reading** — primary sources first.

In the interview and Summary are required from system design Part 2 onward and in every
frontend design lesson. Lessons written before them (system design 0.2–1.9) gain them in a later
pass; until then they keep the older eight sections.

### Deep dives and length

Under Diagram, each mechanism is a `###` deep dive told as the life of one request, message or
page: one scenario, walked step by step, each step raising the problem the next one solves. Each
option a deep dive offers ends with two short parts:

```markdown
> **Say it in the room:** "I'd server-render the first screen, because the slowest phones are
> the ones that wait for our script."

**Reach for it when** the first screen must show before scripts load. **Not when** the page sits
behind a login and is used all day.
```

Teaching length — the prose from What breaks through In the interview; the Key terms box, code,
Mermaid, Drill and later not counted — is about
2,000–2,500 words for a system design lesson (a 12-minute read) and about 1,000–1,400 words for a
frontend design lesson (a 7-minute read; that course promises interview readiness in an hour).

### In the interview format

```markdown
## In the interview

**Time budget.** About five minutes on rendering, then move on unless they push.

**Signal words.**
- They say "slow networks" or "emerging markets" → server-render the first screen.

**How candidates fail.**
- Name a framework instead of the reason for it.

**What each level shows.**

| Level | The answer shows |
|-------|------------------|
| Mid | Picks a sensible option and says why |
| Senior | Names the cost of the choice and how they would measure it |
| Staff | Sets the rule a whole team follows, and how it is enforced |
```

The structure follows the interview-prep sites the owner studied (Hello Interview, AlgoMaster).
Only the structure: no text, examples, numbers or diagrams come from them.

### Key terms format

```markdown
:::note[Key terms]
- **Latency** — how long one request takes, from sending it to getting the answer.
- **Throughput** — how many requests the system finishes per second.
:::
```

One term per line, in the order the lesson uses them. An abbreviation always carries its full name:
**TCP (Transmission Control Protocol)**, **QPS (queries per second)** — in the box and where the text
first uses it. Each definition is one sentence a reader can
say aloud. Use the course's one word per concept; a synonym an interviewer may use goes in brackets
after the term, e.g. **Requests per second (QPS)**.

### Code

Code is optional. It appears only where it shows the mechanism better than words or a diagram:
short (about 20 lines at most), runnable, no framework scaffolding. A lesson about method or
communication (how to answer, how to estimate) normally has none.

- **Application logic** (a rate limiter, a retry, an idempotent handler, a worker) is always written
  twice, in **TypeScript** and **Python**, as tabs. The two versions do the same thing. When the
  example is an HTTP endpoint, the Python version uses **FastAPI** and the TypeScript version uses
  **NestJS**. Show the NestJS controller (and service, if the logic lives there), not the module
  and bootstrap; say so in one line under the tabs. Format:

  ````markdown
  <div class="code-tabs">

  ```ts
  ...
  ```

  ```python
  ...
  ```

  </div>
  ````

- **Data** is SQL (PostgreSQL dialect). **The wire** is curl and raw HTTP. **Infrastructure** is the
  real config (nginx, YAML), only when the lesson is about that piece. These are single-language.
- **Pseudocode** only when the language does not matter (an algorithm in the abstract).
- Exercises give the interface and the tests, never the solution code.

### Mock interview format

A scripted interview session appears only where the owner asks for one — today, lesson 0.2 of the
system design course. Other lessons do not add one; their interview practice is the Drill. When a
session is used, it takes this exact shape, so a program — the planned AI interviewer and its
knowledge bank — can split it into steps, turns and coaching notes:

```markdown
<div class="mock-interview">

#### ① Requirements · 00:00–05:00

**Interviewer:** Design a leaderboard for a mobile game.

**Candidate:** Before I draw anything, who reads it, and how fresh must it be?

> **Why this works:** asks the question that decides the design before proposing one.

</div>
```

One `####` heading per step (number, name, time range); one paragraph per turn, starting
`**Interviewer:**` or `**Candidate:**`; one `> **Why this works:**` line per key move. No lists,
tables or code inside a turn. The session does not count toward the lesson's word limit.

### Drill format

Plain Markdown, so it works in any site engine:

```markdown
### Drill 1 — interview question

Two customers book the last slot at the same moment. Walk through what happens and fix it.

<details>
<summary>Model answer</summary>

...

</details>

<details>
<summary>Rubric</summary>

- Names the race (read-then-write without a lock) — 2
- Offers a fix and its cost — 2
- ...

</details>
```

### Writing a lesson or capstone

Always through the `lesson-writer` skill (`.claude/skills/lesson-writer/SKILL.md`): research, real
case, draft, checks, hand back — in that order. Then through the `lesson-review` skill
(`.claude/skills/lesson-review/SKILL.md`), which makes the draft enjoyable to read in the owner's
voice without changing a fact.

## Writing standard

- **Who it is for.** Anyone who ships product but was never formally taught system design,
  self-taught engineers, frontend engineers moving to full-stack, and anyone preparing for system
  design interviews. Present each subject from first principles, without the jargon and complexity
  that make it overwhelming, so the reader walks into an interview comfortable. Assume they know the browser, HTTP
  from the client side and a framework; assume nothing about servers, databases or distributed
  systems. Bridge from what a frontend engineer already knows when it helps.

- **Plain language first — the course's promise.** The key terms are what make the reader
  technically sound; the plain explanation is what keeps them from being jargon. So never avoid a
  term an interviewer expects: explain the idea in plain words, then name it.
  Introduce a technical term only if an interviewer would expect the reader to use it; otherwise
  say it plainly and never name it. No sentence introduces more than one new term. The Key terms box
  holds at most about 15 terms: the vocabulary the reader needs for this topic's interview, not
  every word the lesson touches. One concept, one word, throughout a course. A reader with no
  formal training must finish the lesson without feeling buried.
- **Derive, do not list.** Every pattern is introduced by the failure it fixes.
- **Any system, not one product.** The course teaches how to design any system; it is not "how to
  build a booking platform". Each lesson's running example is the system that best shows its
  concept — a chat app, a feed, a payments flow, a video service, a ride-hailing map, an AI
  assistant, a reminder — and examples vary from lesson to lesson. Prefer everyday features most
  developers have built or used (notifications, uploads, login, a feed) over exotic ones. No single
  product setting — booking included — becomes the course's default; keep one only where it is a
  good fit for the concept.
- **Design level, not implementation detail.** Teach the mechanism and its trade-off at the level an
  interviewer probes: what happens, why, and what it costs. Name a tool only as the well-known
  example of a pattern. Leave out library defaults, command-line flags, config directives, version
  quirks and exact vendor settings, unless the lesson's point depends on that detail; then give it
  once, dated. Exercises may use a real tool, but the lesson text does not teach the tool.
- **Currency neutral.** Lessons write amounts without a currency symbol ("a 5,000 deposit"), so
  readers anywhere see themselves in the example. Where the unit matters, say "the currency's
  smallest unit" and give several at once (cents, pence, kobo). The Real case says "one currency"
  rather than naming it.
- **Roost is a source of cases, not the subject.** The Real case section may draw on any Roost
  subsystem — scheduling, payments and money, messaging and channels, the AI agent, metrics,
  records — not only booking. Roost never supplies a lesson's running example.
- **Well researched.** Facts come from primary sources — papers, official docs, engineering blogs
  of the company that built the thing. Cite them in Further reading. Never write a fact from memory
  that you have not checked.
- **A lesson, not a paper.** No citations or standard numbers in the text (no "RFC 7766", no
  "§ 4.2"). Sources live in Further reading. The text may say who says something when that matters
  to the reader ("the TCP standard", "Google's SRE book").
- **Date volatile facts.** Model prices, context windows, library versions and cloud limits change
  monthly. State the date next to the number and update `last_verified`.
- **Honest about gaps.** Where the real case is single-region or small-scale, say so. Never let a
  lesson imply production experience that does not exist.
- **Diagrams are Mermaid**, validated before commit.

## Running a session (tutor role)

1. **Teach new material before testing it.** Grill only what the learner has already met.
2. **On their own system, grill first.** There they know things, and gaps only show under pressure.
3. **Socratic, not answers.** Ask the question that gets them one step further; never hand over the
   answer they are one step from, and never write their exercise code.
4. **Predict before reveal.** Ask what they expect before showing it. The gap is the lesson.
5. **Score honestly and say the number.** A failed exit test means the lesson repeats.
6. **Watch for fatigue.** "Too hard" after a run of correct answers means the steps are too big —
   make them smaller rather than pushing through.
7. **Record each session in `.private/PROGRESS.md`** — what was covered, scores, what they could not
   explain, what comes next.

## How the project evolves

| Stage | What exists |
|-------|-------------|
| 1. Static | Researched lessons, diagrams, drills with revealable answers, labs |
| 2. Light interaction | Self-check quizzes and progress stored in the browser |
| 3. AI tutor | Socratic questioning per lesson, mock interviewer, rubric scoring |

Build only the current stage. The lesson contract is what makes stage 3 possible later; tutor
features are not built until stage 3 is designed.

## Git

- Commit only when asked. Never push until the owner says "push" in that conversation.
- No `Co-Authored-By` trailer on commits.
- Committed files are written in plain English — not shorthand.
