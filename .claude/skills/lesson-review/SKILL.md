---
name: lesson-review
description: Use when a lesson or capstone in this repo is technically complete but reads flat, dry, list-heavy or like a reference sheet — after lesson-writer has drafted it and before the owner reads it — or when the owner asks to make a lesson more enjoyable, more engaging or more in their voice.
---

# Lesson review

A lesson from `lesson-writer` is correct. This skill makes it a pleasure to read **without making it
less correct**: same facts, same contract, the owner's voice. The reader should want to keep going
and should be able to say every idea aloud in an interview.

## 0. Load the inputs

- The lesson file and its research record, `.private/research/<id>.md`.
- `AGENTS.md` § "The lesson contract" and § "Writing standard".
- `.private/voice.md` — the owner's voice. It is private (it quotes the owner), so it is never
  committed. It is a provisional guide that the owner will improve; lessons are revised when it
  changes, so never wait on it. If the file is missing, use the fallback register below and say so
  in the hand-back.

  **Fallback register:** plain and understated; short sentences, a long one only for a chain of
  cause; decisions and verdicts in one line; blunt without being rude; asks the question a reader
  would ask, then answers it; no hype, jokes, slogans or motivational endings.
- Copy the lesson to `<scratchpad>/<id>-before.md` before the first edit. The fact check compares
  against it.

## 1. What stays exactly as it is

The edit touches prose only. These come out unchanged, or the change is reported to the owner:

- Frontmatter, section headings and their order, every `<details>` block's structure, and the
  Key terms box (its terms and their meaning; wording may be made plainer).
- Every number, unit, quote, link, code span and term definition.
- The Mermaid source.
- Drill rubrics and their points, model answers' technical content, exit-test questions.

## 2. What an enjoyable lesson is

Edit until every line below is true of the lesson.

| Part | What it is |
|------|-----------|
| **Opening** | "What breaks" puts the reader inside one moment — a prompt, a screen, a 2 a.m. page — and lets the failure land before the concept is named. The concept arrives as the fix. |
| **Questions** | Each section turns on a question a reader would really ask ("so is the queue needed?"), asked once, then answered. The owner thinks in questions; the lesson does too. |
| **One example** | One concrete running example, carried from "What breaks" to the drills, with later sections pointing back to what it showed earlier. |
| **Rhythm** | Mostly short sentences. A long one only when it carries a chain of cause ("because… so… which means…"). Lists only for items that are truly parallel; anything with an order of cause is prose. |
| **Voice** | The register in `.private/voice.md`: plain, understated, decisive, blunt without being rude. Verdicts in one line. Grammar and spelling corrected. |
| **Claims** | Every sentence that says how the world is — including how interviewers, engineers or users behave — traces to the research record or is labelled as this course's view ("this course's suggestion", "in our experience" only if true). |
| **Length** | Within 5% of the word count before the edit. Every sentence added pays for itself by one removed. |

## 3. Check before handing back

All must pass; report each result.

- [ ] **Facts** — `node .claude/skills/lesson-review/scripts/fact-diff.mjs <scratchpad>/<id>-before.md <lesson>`.
      Exit 0, or every LOST/ADDED line is explained to the owner (a renamed heading, dialogue
      reformatted as a quote). A changed number or quote is restored, never explained away.
- [ ] **Claims** — list every sentence added or rewritten that states a fact about the world, with
      its source line in the research record or its "course's view" label. A sentence with neither
      is removed.
- [ ] **Length** — `wc -w` before and after; within 5%.
- [ ] **Shape** — What breaks is about 150–250 words; each trade-off is a short "X or Y?" with gain,
      cost and when to choose the other; In the interview and Summary are present where the
      contract requires them; no citations or standard numbers in the text.
- [ ] **Abbreviations** — every abbreviation in the Key terms box and at its first use in the text
      carries its full name, e.g. TCP (Transmission Control Protocol).
- [ ] **Design level** — no library defaults, flags, config directives or version quirks unless the
      lesson's point depends on one. List any you removed.
- [ ] **Plain language** — the Key terms box has at most about 15 terms; each term is explained in
      plain words before (or as) it is named; no sentence introduces two new terms; terms an
      interviewer would not expect are said plainly instead. List any term you demoted.
- [ ] **Voice** — read three paragraphs aloud against `.private/voice.md`. Each must sound like the
      owner explaining it to a colleague, not like a magazine.
- [ ] **Contract and build** — `cd site && npm run build` passes.
- [ ] **Public-repo scan** — the scan in `lesson-writer` § 5.

## 4. Hand back

Tell the owner, per section: what changed and why, in one line each. Then the check results, the
word counts, any LOST/ADDED line from the fact check with its explanation, and the voice version
used (the version line at the top of `.private/voice.md`, or "fallback register"), so lessons can
be revised when the guide improves. An unsourced claim that was already in the lesson is listed
for the owner, not fixed here; it never blocks the hand-back. Leave `status: draft`;
commit only when asked.

## Signs the edit went wrong

Found while testing this skill: an unguided rewrite of lesson 0.2 kept every fact, but grew 13% and
read like a tech magazine. If the edited lesson has any of these, edit again:

| In the text | Why it fails |
|-------------|--------------|
| An aside for a laugh ("three databases, because why not") | The owner's voice is plain and understated; the joke dates and distracts |
| A slogan ("a plan, not a cage"; "an honest four beats a padded seven") | Sounds like a poster; the plain sentence it replaced was clearer |
| Fragments stacked for drama ("A queue. A worker pool. A cache.") | Rhythm by trick; the owner uses short sentences, not sentence pieces |
| A new claim about people ("interviewers like watching that happen") | An unsourced fact, however friendly — fails the Claims check |
| More words than before, but the same ideas | Padding; fails the Length check |
