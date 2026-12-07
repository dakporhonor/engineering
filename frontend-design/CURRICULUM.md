# Frontend Design — Interview Ready in an Hour

A short course for the frontend part of a full-stack or frontend interview: the questions a
frontend lead asks after "tell me about something you built", answered from first principles.

**Goal:** in 30 to 60 minutes you can talk through any frontend design question, back each choice
with how you would measure it, and name what it costs.

**Audience:** engineers who build interfaces every day but have never had to defend those choices
out loud: self-taught engineers, backend engineers moving towards the frontend, and anyone with a
frontend or full-stack interview coming up. It assumes you know HTML, CSS, JavaScript and one
component framework. Each term is explained in plain words before it is named.

**Sibling course:** [System design — first principles](/engineering/system-design/) goes deeper
on the server side. Its lesson 1.8, Frontend architecture, is the long version of lesson 1.1 here.

---

## How to use it

### Two paths

- **One hour:** read the nine lessons in order. Each is about a seven-minute read, then a drill.
- **Thirty minutes:** in each lesson read only **In the interview** and the **Summary**, then
  try Drill 1 cold. Come back for the rest of a lesson when a drill answer comes out thin.

### Every lesson has the same shape

1. **What breaks** — the failure that makes the concept necessary
2. **Mental model** — one picture to hold in your head
3. **Diagram** — the mechanism, walked through one page or one user at a time
4. **Real case** — where a production system (Roost) met it, written as a pattern
5. **Trade-offs** — what each choice costs, and when you would choose the other
6. **In the interview** — time budget, signal words, how candidates fail, what each level shows
7. **Drill** — a cold question, a follow-up, and one hands-on exercise
8. **Exit test** and **Summary** — answer cold, then revise from the checklist

### Evidence, not adjectives

Two claims sink frontend candidates more than any other: "it's fast" and "it's accessible",
said without proof. Lessons 1.2 and 1.3 are about turning each into a number or a check you can
name. Read them first if you only have time for two.

### Course map

```mermaid
flowchart LR
  F[0.1<br/>The interview] --> R[1.1<br/>Rendering]
  R --> P[1.2<br/>Performance]
  R --> A[1.3<br/>Accessibility]
  R --> S[1.4<br/>State and data]
  S --> X[1.5<br/>Security]
  P --> T[1.6<br/>Testing]
  A --> T
  T --> D[1.7<br/>Design systems]
  D --> O[1.8<br/>Production]
```

---

## Part 0 — Orientation

| # | Lesson | Real case |
|---|--------|-----------|
| 0.1 | How a frontend design interview runs — requirements, component tree, data model, interface (API), deep dives | |

## Part 1 — The questions a frontend lead asks

| # | Lesson | Real case |
|---|--------|-----------|
| 1.1 | Rendering choices — client-side, server-side, static, incremental, server components, hydration | a server-rendered public page beside a client-rendered dashboard |
| 1.2 | Performance with evidence — Core Web Vitals, lab versus field data, budgets, proving "fast on a slow phone" | a business page hidden until its scripts loaded, measured before and after |
| 1.3 | Accessibility — semantics first, keyboard and focus, ARIA, headless components, WCAG levels, testing it | a perfect automated score with no checks in the build |
| 1.4 | State and data — server state versus client state, caching, optimistic updates, forms | a dashboard that keeps server state in a query cache |
| 1.5 | Frontend security — XSS, Content Security Policy, where tokens live, CSRF, third-party scripts | |
| 1.6 | Testing strategy — unit, component, end-to-end, visual and accessibility checks in CI | one test per behaviour a user can see |
| 1.7 | Design systems and scaling the codebase — tokens, component APIs, monorepos, micro-frontends | one design system, three visual registers |
| 1.8 | Running it in production — real-user monitoring, error tracking, feature flags, offline, internationalisation | a service-worker update that can strand installed apps |
