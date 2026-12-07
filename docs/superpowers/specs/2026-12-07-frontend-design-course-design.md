# Frontend design course — design

Date: 2026-12-07 · Status: approved by the owner in conversation (option 1 and the style blend)

## Intent

A frontend lead in a full-stack interview asks two things a system design course does not prepare
for: "how do you know it's accessible?" and "how do you know it's fast?". This course answers those
and the other frontend questions such interviews turn on, and gets a reader interview ready in 30 to
60 minutes. It is a public course beside `system-design/`, written from first principles.

## Goals

- Nine short lessons (0.1, 1.1–1.8), each about a seven-minute read, to the lesson contract.
- A 30-minute path: In the interview + Summary + Drill 1 of each lesson.
- Lessons 1.2 (performance) and 1.3 (accessibility) teach how to turn "fast" and "accessible"
  into evidence: a measured number, a check in the build, a manual pass.
- The site picks it up with no site-code change (a folder with `CURRICULUM.md`).

## Non-goals

- Teaching a framework or a tool. Tools appear only as the well-known example of a pattern.
- Repeating system design lesson 1.8; lesson 1.1 here is its short version and links to it.

## Anti-goals

- Roost internals in a public page (hostnames, paths, service names, controls). Cases are patterns.
- Claiming accessibility or performance work that was not done. The real cases state the gaps.
- Copying text, examples or diagrams from the interview-prep sites whose structure we borrow.

## Approaches

| Option | Trade-off | Verdict |
|--------|-----------|---------|
| **Short course, nine lessons** | Contract and schema stay enforced, tutor-ready, extendable. Cost: nine files to write and review. | **Chosen** |
| One long cram page | Fastest to read top to bottom. Cost: breaks the contract and schema; hard to grow. | Rejected |
| Cram page now, lessons later | Twice the writing; the two drift. | Rejected |

## Decisions

- Folder `frontend-design/`; ids 0.1 and 1.1–1.8 (the schema requires `<part>.<n>`).
- Contract change for both courses (AGENTS.md, `lesson-writer`, `lesson-review`): new sections
  In the interview and Summary; deep dives told as the life of one request with "Say it in the room"
  and "Reach for it when / Not when"; teaching length 1,000–1,400 words here, 2,000–2,500 for
  system design Part 2 on.
- Order: lessons 1.2 and 1.3 first as samples for the owner's review, then 0.1, 1.1, 1.4–1.8.

## Left to the builder

- Each lesson's sources, through `lesson-writer` research.
- Prerequisites stay within the course (the schema checks ids per course); a link to the system
  design course goes in the text.
