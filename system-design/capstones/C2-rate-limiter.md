---
id: "C2"
title: Rate limiter
part: 5
level: beginner
prerequisites: ["2.10"]
objectives:
  - Compare fixed window, sliding log, sliding window counter, token bucket and leaky bucket, and choose one for a stated limit
  - Decide where a limiter runs and say what each place can and cannot see
  - Keep one limit correct across many servers with an atomic operation on a shared store, and name the race it prevents
  - Refuse a request with a 429 status, a Retry-After value and rate-limit headers a client can act on
  - Choose fail-open or fail-closed for each limit when the counter store is down, and say what the user sees
  - Combine per-key, per-account and per-IP limits without one tier spending another tier's quota
status: draft
last_verified: 2026-12-07
---

## Prompt

Set a timer for 45 minutes. Use a whiteboard or Excalidraw. Read nothing below this section until
the timer ends.

> We run a public weather API. Developers sign up, get an API key and call us from their apps.
> Some keys are free and some are paid. Last month one free key sent us more traffic than all our
> paying customers together, and everyone's requests got slow. Design a rate limiter that protects
> the API.

That is all the interviewer gives you. Everything else, you ask for or assume out loud.

## Spot the pattern

<details>
<summary>Signals and principle</summary>

**Signals in the prompt.** "Protects the API". "One key sent more traffic than everyone else".
"Free and paid". In other prompts the same problem hides behind "throttle", "N per minute",
"abuse", "stop scrapers" or "fair use".

**The principle.** Counting in time windows, with the counter shared. Every request asks one
question: has this caller used up its allowance for the current stretch of time? Answering it on
one server is a loop and a number. Answering it on twenty servers at once, in under a millisecond,
without letting a burst slip through the gaps between them, is the design.

**What it is not.** It is not a queue: a rate limiter mostly says no straight away rather than
making requests wait. And it is not a security wall. It slows abuse down and keeps one caller from
starving the others. It does not prove who anyone is.

</details>

## Guided pass

Answer each checkpoint before you open its hint. The steps are the seven from lesson 0.2.

**1. Requirements.** Who is limited, by what, and what happens to a refused request? Write the
functional requirements and at least three non-functional ones with numbers.

<details>
<summary>Hint</summary>

Ask: limited per API key, per account, per IP address, or all three? Is "60 a minute" a contract
the developer reads, or a rough fairness rule? Must a burst of ten calls on page load be allowed?
For the non-functional side, think about how much time the check may add to every request, how
accurate the count must be, and what happens to the API when the limiter itself is broken.

</details>

**2. Estimates.** How many limit checks a second at peak, and how much memory do the counters
need? Does it fit on one machine?

<details>
<summary>Hint</summary>

Every request is at least one check, so checks per second equal requests per second, times the
number of rules each request passes through. Memory is the number of callers active at once,
times the size of one counter. A counter is a couple of numbers and a key name.

</details>

**3. API.** What does the rest of the system call, and what does a refused developer receive?

<details>
<summary>Hint</summary>

Two contracts. Inside: one call that takes who is asking, which rule and how much the request
costs, and returns allowed or not, how much is left and how long to wait. Outside: the HTTP
response the developer's code reads. Which status code? Which headers?

</details>

**4. Data.** What is a rule, what is a counter, and where does each live?

<details>
<summary>Hint</summary>

Rules change rarely and are read on every request. Counters change on every request and are
worthless after a few minutes. Those two facts point to two different stores.

</details>

**5. High-level design.** Draw the boxes. Where does the check happen?

<details>
<summary>Hint</summary>

The check should run before any expensive work, on every path into the API, in a place the
developer cannot bypass. Where is that?

</details>

**6. Deep dive.** Pick the counting method, then make it correct across twenty servers.

<details>
<summary>Hint</summary>

Count with a fixed one-minute window and look at second 59 and second 60. Then picture two
servers reading the same counter at the same moment. Both problems have a known fix.

</details>

**7. Failure modes.** The counter store goes down at 14:00. What does the API do?

<details>
<summary>Hint</summary>

Two bad options: refuse everyone, or allow everyone. Is the answer the same for "60 weather
calls a minute" and "5 login attempts a minute"?

</details>

## Reference design

Open this only after the guided pass.

<details>
<summary>Reference design</summary>

### Requirements

**Functional.**

- Each API key has a limit set by its plan: free keys 60 requests a minute, paid keys 1,200 a
  minute. Short bursts above the steady rate are allowed, up to a set size.
- An account with many keys also has an account-wide limit, so one customer cannot get around
  their plan by creating fifty keys.
- Requests with no key — signup, login — are limited per IP address, and login attempts are
  also limited per account.
- Some endpoints cost more than others. A bulk history export counts as 10 requests.
- A refused request gets a clear answer: a 429 status, how long to wait and how much is left.
- Operators can change a limit without a deploy.

**Out of scope.** Billing for usage, monthly quotas, blocking whole countries, bot detection.
Say them out loud and park them.

**Non-functional.**

- The check adds at most 2 ms at the 99th percentile to each request. (This course's number for
  the example. The point is to state one.)
- Fairness limits may overshoot by a few percent. Login limits may not overshoot.
- If the limiter breaks, the weather API keeps answering. A limiter that takes down the thing it
  protects has failed at its only job.
- Limits hold across every server, not per server.

### Estimates

Assume 1 billion requests a day. A day has 86,400 seconds; round to 100,000, as lesson 0.3 does:
about 10,000 requests a second on average. Assume the peak is five times that: **50,000 a second**.

Each request passes through two rules, its key and its account. If both are checked in one call to
the counter store, that is 50,000 store calls a second.

Is that one machine? The Redis documentation's sample runs, checked 2026-12-07, show one instance
doing about 180,000 plain writes a second without batching, and about 70,000 a second for a small
script. A script that checks two buckets is heavier still. So one instance is too close to the
line. Counters for different callers never touch each other, so they split cleanly: four shards,
split by account, gives about 12,500 calls a second each and room to grow.

Memory. Assume 100,000 active keys and 50,000 active accounts at peak, plus a million IP
addresses hitting signup and login in an hour. Assume a counter is about 100 bytes with its key
name. That is about 1.15 million counters × 100 bytes ≈ **115 MB**. It fits in memory on one
machine with room to spare. Memory is not the problem; calls per second are.

Latency. A round trip inside one data centre is about 0.5 ms. One store call per request fits the
2 ms budget. Three sequential calls would not leave much room. So: one call per request.

**The decision the estimates settle:** the counters live in memory, in a store that is split by
account, and each request makes exactly one call to it.

### Core entities

- **Caller** — who is counted: an API key, an account or an IP address.
- **Rule** — a limit attached to a kind of caller and, optionally, an endpoint: "free key: 60 a
  minute, bursts of 20".
- **Counter** — the live state of one rule for one caller. For the method chosen below, it is two
  numbers.
- **Decision** — what the check returns: allowed or not, what is left, how long to wait.

### API

Inside the system, one call:

```text
check(callers: [{rule, subject}], cost) → {allowed, remaining, retryAfterSeconds, policy}
```

It takes every rule that applies to the request at once, so all of them are decided together.
`cost` is 1 for most endpoints and 10 for the export.

Outside, the contract is HTTP. An allowed response carries what is left. A refused one looks like
this:

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 3
RateLimit-Policy: "free";q=60;w=60
RateLimit: "free";a=0;w=3
Content-Type: application/json

{"error": "rate_limited", "message": "Too many requests. Try again in 3 seconds."}
```

The `RateLimit` headers are still a draft; the response contract deep dive below explains what
that means for you.

Operators get a small admin API: `PUT /rules/{id}` to change a limit, `GET /rules` to list them.

### High-level design

```mermaid
flowchart LR
  C["Developer's<br/>app"] --> LB["Load<br/>balancer"]
  subgraph G["Gateway × 20"]
    direction TB
    L["Limiter<br/>check"] --> R["Rules<br/>cache"]
  end
  LB --> G
  G -- "one call<br/>per request" --> S[("Counter store<br/>4 shards")]
  G -- "allowed" --> A["Weather<br/>API servers"]
  G -. "refused:<br/>429" .-> C
  CF[("Rules<br/>database")] -. "pushed on<br/>change" .-> R
```

A request arrives at one of twenty gateways. The gateway looks up the rules for this key in its
in-memory cache, makes one call to the counter store and gets a decision. Allowed: the request
goes on to the weather servers. Refused: the gateway answers 429 itself, and the weather servers
never see it.

### Data model

Rules live in an ordinary database, because they are few, change rarely and need an audit
trail. Each gateway keeps all of them in memory and reloads when one changes.

```sql
CREATE TABLE rate_rule (
  id               text PRIMARY KEY,         -- 'free-key', 'paid-account', 'login-ip'
  subject_kind     text NOT NULL,            -- 'api_key' | 'account' | 'ip'
  endpoint         text,                     -- NULL means every endpoint
  capacity         integer NOT NULL CHECK (capacity > 0),
  refill_per_sec   numeric NOT NULL CHECK (refill_per_sec > 0),
  on_store_failure text NOT NULL            -- 'open' | 'closed'
);
```

Counters live in the in-memory store, one entry per rule and caller:

```text
key:   rl:{account-42}:free-key:k_live_9
value: { tokens: 13.5, updated_ms: 1765100000123 }
expiry: time to refill from empty to full, then the entry disappears
```

The `{account-42}` part keeps every counter of one account on the same shard, so one script can
check the key and the account together. The expiry means an idle caller costs nothing: a missing
counter is the same as a full one.

### Deep dives

#### Deep dive 1 — How do we count?

Follow one request. Key `k_live_9` is on the free plan, 60 a minute. Its app is a dashboard that
fires 15 calls every time someone opens it.

**Approach 1 — Fixed window counter.** Keep one number per key per minute: `count[k_live_9][14:03]`.
Add one per request; refuse once it passes 60; start a new number at 14:04. It is one number and
one atomic increment. The problem is the edge. The key sends 60 requests at 14:03:59 and 60 more
at 14:04:00. Each window saw 60. The API saw 120 in two seconds. Cloudflare describes exactly this
when it rejected the plain counter: the reset lets regular spikes through.

> **Say it in the room:** "A fixed window is the cheapest, but it lets twice the limit through at
> every window edge."

**Reach for it when** the limit is coarse and long, like a daily quota, where an edge burst is
small next to the total. **Not when** the window is short and the backend is fragile.

**Approach 2 — Sliding window log.** Keep the timestamp of every request. On each new one, drop
timestamps older than a minute and count what is left. It is exact: no edge, no guess. It is also
expensive. A paid key at 1,200 a minute stores 1,200 timestamps and trims a list on every call.
Cloudflare calls this "more accurate" with "huge processing and memory requirements".

> **Say it in the room:** "A log is exact, but its memory and its work grow with the limit."

**Reach for it when** limits are small and must be exact, like five login attempts. **Not when**
limits run into the thousands for many callers.

**Approach 3 — Sliding window counter.** Keep two fixed-window numbers, this minute's and last
minute's. Estimate the last sixty seconds by counting the part of last minute that still falls
inside the window. Fifteen seconds into 14:04, three-quarters of the 14:03 window is still in
view. If 14:03 saw 40 and 14:04 has seen 18 so far, the estimate is 40 × 0.75 + 18 = 48. It
assumes last minute's requests were spread evenly. Cloudflare measured it over 400 million
requests from 270,000 sources: 0.003% were wrongly allowed or wrongly refused, and nothing was
refused while under its limit.

> **Say it in the room:** "Two numbers per caller, no edge burst, and the error is small and on
> the side of letting a few extra through."

**Reach for it when** the limit is stated as "N per window" and you want it read almost
literally. **Not when** you want to allow bursts on purpose.

**Approach 4 — Token bucket *(Preferred)*.** Picture a bucket that holds up to 20 tokens and gains
one token a second (60 a minute). Each request takes one token. No token, no request. The bucket
starts full, so the dashboard's 15 calls go through at once. Then the app must slow to the refill
rate. You do not need a timer to add tokens: store the token count and the time you last looked,
and on each request add `seconds since then × rate`, capped at the bucket size.

Why preferred here? Because bursts are how real apps behave. A dashboard fires 15 calls together
and then goes quiet. A token bucket names the two numbers a developer cares about, the steady rate
and the burst size, and stores exactly two numbers per caller. Stripe, Envoy's local limiter and
AWS API Gateway all describe their limiting as a token bucket.

> **Say it in the room:** "I'd use a token bucket: the refill rate is the plan's limit, the bucket
> size is the burst we allow, and the state is two numbers."

**Reach for it when** callers are bursty apps and you want to allow that within a cap. **Not
when** the backend must never see a burst at all.

**Approach 5 — Leaky bucket.** Requests join a queue that drains at a fixed rate, like water
through a hole. Whatever comes in, the backend sees a smooth flow. A full queue refuses. NGINX's
request limiter works this way: requests above the rate are delayed, and refused once they pass
the allowed burst. The cost is waiting. A request can sit in the queue for seconds, and the
developer's app sees a slow API rather than a clear "slow down".

> **Say it in the room:** "A leaky bucket protects a fragile backend by smoothing, and the price
> is that callers wait instead of being told."

**Reach for it when** the thing behind you needs a steady rate, such as a payment provider or an
old system. **Not when** callers would rather be refused fast than kept waiting.

Practitioners do not agree on one answer. Stripe built on token buckets; Cloudflare chose the
sliding window counter, partly because its store only offered get, set and increment, which could
not run a leaky bucket atomically. The store you have shapes the algorithm you can run.

#### Deep dive 2 — Where does the limiter live?

**Approach 1 — In the client.** Ship an SDK that spaces out its own calls. It is polite and it
cuts wasted calls, but you cannot trust it. The free key that caused the outage can call the API
with curl.

**Approach 2 — Inside each service.** Each weather service checks limits in its own code. It
knows the most about the request, such as which query is expensive. But every service must
build it, and by the time the check runs the request has already used a connection and a worker.

**Approach 3 — At the API gateway *(Preferred)*.** The gateway is the one door every request goes
through. It already knows the API key, because it checks it. A refused request costs a few
microseconds and a store call, not a database query. One team owns the rules.

**Approach 4 — In a sidecar next to each service.** A proxy such as Envoy runs beside each
service and limits what reaches it. It is the right tool for limits between internal services,
where there is no gateway in the path.

> **Say it in the room:** "I'd put per-key limits at the gateway, the one door every request
> uses, and keep a concurrency cap inside the export service for the expensive work."

**Reach for the gateway when** the limit is about who is calling. **Reach for the service when**
the limit is about what the request costs, such as how many exports may run at once. Stripe runs
both kinds: a rate limiter per user and a separate cap on requests in progress at once.

#### Deep dive 3 — One limit, twenty gateways

The gateway is twenty machines. Key `k_live_9` has 5 tokens left, and its next 10 requests land on
10 different gateways in the same millisecond.

**Approach 1 — Each gateway counts alone.** Give each gateway a twentieth of the limit. It needs
no network call. It is also wrong in a way users notice. A client keeps one connection open and
all its requests reach the same gateway, which refuses it at 3 a minute while the other 19
gateways sit on unused allowance. NGINX's limiter keeps its counters in shared memory on one server,
unless a commercial sync option is turned on.

**Approach 2 — A shared store, read then write.** Every gateway reads the counter from the store,
decides, and writes the new value. Now follow two gateways. Both read "5 tokens". Both allow. Both
write "4". Two requests went through and only one token was spent. With ten gateways, ten
requests go through on 5 tokens. This is a race: the gap between reading and writing is where the
limit leaks.

**Approach 3 — A shared store, one atomic operation *(Preferred)*.** Move the decision into the
store. Redis runs a short script as one step: nothing else touches the data while it runs. The
script reads the bucket, adds the refill, takes the tokens if there are enough, writes the bucket
back and returns the decision. Ten gateways send ten scripts; the store runs them one after
another; exactly five are allowed. Redis's own documentation walks through a rate-limiter counter,
points out a race in it and fixes it with a script in the same way.

> **Say it in the room:** "The check and the decrement happen in one atomic script in the store,
> so two gateways can never both spend the last token."

**Approach 4 — Local counting, synced in the background.** Each gateway counts locally and sends
its increments to the store without waiting. Cloudflare does this: increments run in the
background so they never slow a request, and once a caller is over the limit, a "block until"
flag goes to every server, which caches it and stops asking. Envoy pairs a local token bucket that
absorbs bursts with a call to a global limit service. It is faster and it overshoots: between two
syncs, every gateway can let a few extra requests through.

**Reach for the atomic script when** one store call fits the latency budget, as it does here at
0.5 ms. **Reach for local counting with sync when** the call does not fit, for example at the
edge across hundreds of locations, and a few percent of overshoot is acceptable.

#### Deep dive 4 — What does a refused developer get?

The status is **429 Too Many Requests**. The HTTP standard says a 429 means the user sent too
many requests in a given time, that it may carry a Retry-After header, and that caches must not
store it. The standard deliberately does not say how you identify the user or count.

**Retry-After** tells the client how long to wait, either in seconds (`Retry-After: 3`) or as a
date. Send seconds: a client with a wrong clock still reads "3" correctly.

Then the client wants to slow down before it is refused. Today there is no finished standard for
that. GitHub, for example, sends its own `x-ratelimit-limit`, `x-ratelimit-remaining` and
`x-ratelimit-reset` headers. The IETF HTTP APIs working group is standardising `RateLimit-Policy`
(the rules: quota and window) and `RateLimit` (what is left now). As of 2026-12-07 it is an
Internet-Draft, version 12 dated 20 November 2026, not an RFC. It has changed shape between
versions: the first draft, in 2020, used `RateLimit-Limit`, `RateLimit-Remaining` and
`RateLimit-Reset`. So: send Retry-After always, and treat the draft headers as a courtesy you
version and document.

Is 429 always right? No. Stripe answers with 503 when it is shedding load to protect the whole
system, and 429 when one caller is over its own limit. The status tells the developer whose fault
it is.

#### Deep dive 5 — The store goes down at 14:00

**Approach 1 — Fail closed.** No answer from the store, refuse the request. The weather API is
now down for everyone, caused by a component that exists to keep it up.

**Approach 2 — Fail open.** No answer, allow the request. The API stays up and, for a while,
nobody is limited. Stripe's limiters fail open: an error in the limiter must not break the API.
Envoy lets traffic through when its limit service cannot be reached, unless you configure it to
deny.

**Approach 3 — Decide per rule, with a local fallback *(Preferred)*.** Give each rule an
`on_store_failure` setting. The weather rules fail open, but not to "unlimited": each gateway
falls back to a coarse local bucket, about a twentieth of the limit with generous bursts, so the
one runaway key is still slowed. The login rule fails closed, because five guesses a minute is a
security limit and an outage is exactly when an attacker would push. Put a short timeout on the
store call, a few milliseconds, so a slow store counts as a down store. Alert on every fallback.

> **Say it in the room:** "Fairness limits fail open to a rough local limit; security and cost
> limits fail closed. The limiter must never be the reason the API is down."

The course's view, not a rule from any source: the choice follows what the limit protects. If it
protects capacity, failing open costs a little capacity. If it protects an account from password
guessing, failing open costs the account.

#### Deep dive 6 — Key, account and IP together

A paid request from `k_live_9` passes two rules: its key (1,200 a minute) and its account (3,000 a
minute across all keys). The key bucket has tokens. The account bucket is empty. Refuse.

The trap is the order. If the gateway takes a token from the key, then finds the account empty,
the request is refused but the key's token is gone. Under load, refused requests drain the other
tier's allowance. So the script checks every bucket first and takes from all of them only if all
of them allow. This works because the key and account counters sit on the same shard, which is
why the store is split by account.

AWS API Gateway is one public example of tiers: per client, then per method, then per account,
then the whole region, each a cap under the next. Its documentation calls its limits best-effort
targets, not guaranteed ceilings. That is honest, and it is true of every distributed limiter that
syncs counts in the background.

The export costs 10. The same script takes `cost` tokens, so a bucket of 20 allows two exports at
once and then one every ten seconds.

### Final architecture

```mermaid
flowchart LR
  C["Developer's<br/>app"] --> LB["Load<br/>balancer"]
  subgraph G["Gateway × 20"]
    direction TB
    L["Limiter:<br/>one atomic<br/>script call"]
    FB["Local fallback<br/>buckets"]
    R["Rules<br/>cache"]
  end
  LB --> G
  subgraph S["Counter store"]
    direction TB
    S1[("Shard 1–4<br/>split by account")]
    RP[("Replicas")]
  end
  G -- "check(key + account,<br/>cost)" --> S1
  S1 -.-> RP
  G -- "allowed" --> A["Weather API<br/>+ export concurrency cap"]
  G -. "429 + Retry-After<br/>+ RateLimit headers" .-> C
  CF[("Rules<br/>database")] -. "push" .-> R
  G -. "decisions,<br/>fallbacks" .-> M["Metrics<br/>+ alerts"]
```

What changed from the first sketch: one script checks every tier at once; counters are split by
account; each gateway has fallback buckets for when the store is down; the export service caps
work in progress; and every decision becomes a metric. New rules go out in "watch" mode first —
log what would be refused, enforce later. Stripe calls this a dark launch.

### What each level shows

| Level | The answer shows |
|-------|------------------|
| Mid | Picks a token bucket or sliding window and explains it; puts the limiter in front of the API; returns 429 with Retry-After |
| Senior | Finds the read-then-write race and fixes it with one atomic store call; sizes calls per second and shards the store; chooses fail-open or fail-closed per rule and says what the user sees |
| Staff | Sets the rule model the whole company uses (tiers, cost per endpoint, failure policy per rule); plans the rollout in watch mode; treats the response headers as a public contract and versions them; knows when to trade exactness for local counting |

These levels are this course's view of what each answer shows.

</details>

## Diff

Put your 45-minute attempt next to the reference design. Write down three things the reference
has that your attempt missed. For each, write one sentence on what would have gone wrong in
production without it: which request gets through that should not, which one is refused that
should not be, or what the developer on the other side cannot work out.

## Twists

**Twist 1 — "Now 100×."** Traffic grows to 5 million requests a second. What breaks first, and
what do you change?

<details>
<summary>Answer</summary>

Re-run the estimates. 5 million store calls a second is about 70 shards even if each one runs
flat out at 70,000 scripts a second, and every request still pays a network round trip. Memory is still small. So the store's
calls per second break first, not its memory.

Two changes. First, stop asking the store for every request: each gateway takes a batch of tokens
for a busy key, say 50, and spends them locally, asking again when they run out. Quiet keys still
go to the store. Store calls fall by the batch size for the keys that matter. Second, cache the
refusal: once a key is over, every gateway remembers "blocked until 14:03:12" and stops asking,
as Cloudflare does. The cost of both: a key can overshoot by up to a batch per gateway. State that
number. For login limits, keep the exact path.

</details>

**Twist 2 — "A region fails."** The API runs in two regions, each with its own store. One region
goes down and its traffic moves to the other. What happens to the limits?

<details>
<summary>Answer</summary>

The surviving region's counters know nothing about what the callers spent in the dead region, so
every moved caller arrives with a full bucket. For one window, callers get up to double their
limit. For fairness limits that is acceptable: say so, and size the surviving region for it. A
shared counter across regions would add an ocean round trip — around 150 ms — to every request,
which breaks the 2 ms budget.

The better design gives each region its own share of a global limit, set from the traffic each
region normally sees, and moves the share with the traffic. Security limits such as login can
afford the slower, shared path, because they run a few times a minute, not thousands of times a
second.

</details>

**Twist 3 — "The product changes."** The company adds an AI forecast endpoint. One call can cost
100 times more than another, depending on how much text it writes. Limits must now be on cost,
not calls.

<details>
<summary>Answer</summary>

The token bucket already takes a `cost`. The hard part is that the cost is only known at the end
of the call. So take an estimate up front (the request's maximum), then settle the difference
when the response is done: give back unused tokens, or take more, letting the bucket go below
zero so the next call waits. The rule gains a unit — "AI units", not requests — and the response
headers say which unit; the IETF draft already has a field for a quota unit. Add a concurrency
cap too, because ten expensive calls running at once hurt the backend even within budget.

</details>

## Build a slice

Implement a single-process token bucket limiter. Then, as a stretch, make the same tests pass
against a shared store.

**The mechanism.** A bucket per key. It holds up to `capacity` tokens and gains
`refillPerSecond` tokens a second. `tryTake(key, cost)` takes `cost` tokens if the bucket has that
many and says so; otherwise it takes nothing and says how many milliseconds until it will have
enough. A new key starts full. Time comes from an injected clock, so tests never sleep.

**The interface.**

<div class="code-tabs">

```ts
export interface Clock {
  now(): number; // milliseconds
}

export interface Decision {
  allowed: boolean;
  remaining: number; // whole tokens left after this call
  retryAfterMs: number; // 0 when allowed
}

export interface TokenBucketOptions {
  capacity: number;
  refillPerSecond: number;
  clock: Clock;
}

export interface RateLimiter {
  tryTake(key: string, cost?: number): Decision;
}

export function createTokenBucket(options: TokenBucketOptions): RateLimiter {
  throw new Error("Not implemented");
}
```

```python
from dataclasses import dataclass
from typing import Protocol


class Clock(Protocol):
    def now(self) -> float: ...  # milliseconds


@dataclass(frozen=True)
class Decision:
    allowed: bool
    remaining: int  # whole tokens left after this call
    retry_after_ms: int  # 0 when allowed


class TokenBucket:
    def __init__(self, capacity: int, refill_per_second: float, clock: Clock) -> None:
        raise NotImplementedError

    def try_take(self, key: str, cost: int = 1) -> Decision:
        raise NotImplementedError
```

</div>

**The tests.** Run the TypeScript ones with `node --test` (Node 24 runs TypeScript directly) and
the Python ones with `pytest`. Save the interface as `limiter.ts` or `limiter.py` beside them.

<div class="code-tabs">

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTokenBucket, type Clock } from "./limiter.ts";

class FakeClock implements Clock {
  t = 0;
  now() { return this.t; }
  advance(ms: number) { this.t += ms; }
}

function setup(capacity = 5, refillPerSecond = 2) {
  const clock = new FakeClock();
  return { clock, limiter: createTokenBucket({ capacity, refillPerSecond, clock }) };
}

test("allows a burst up to capacity, then refuses", () => {
  const { limiter } = setup();
  for (let i = 0; i < 5; i++) assert.equal(limiter.tryTake("key-a").allowed, true);
  assert.equal(limiter.tryTake("key-a").allowed, false);
});

test("refills at the steady rate", () => {
  const { clock, limiter } = setup();
  for (let i = 0; i < 5; i++) limiter.tryTake("key-a");
  clock.advance(1000);
  assert.equal(limiter.tryTake("key-a").allowed, true);
  assert.equal(limiter.tryTake("key-a").allowed, true);
  assert.equal(limiter.tryTake("key-a").allowed, false);
});

test("never holds more than capacity after a long idle", () => {
  const { clock, limiter } = setup();
  clock.advance(60_000);
  for (let i = 0; i < 5; i++) assert.equal(limiter.tryTake("key-a").allowed, true);
  assert.equal(limiter.tryTake("key-a").allowed, false);
});

test("says how long to wait", () => {
  const { limiter } = setup();
  for (let i = 0; i < 5; i++) limiter.tryTake("key-a");
  assert.deepEqual(limiter.tryTake("key-a"), { allowed: false, remaining: 0, retryAfterMs: 500 });
});

test("keeps each key's bucket separate", () => {
  const { limiter } = setup();
  for (let i = 0; i < 5; i++) limiter.tryTake("key-a");
  assert.equal(limiter.tryTake("key-b").allowed, true);
});

test("a refused request takes no tokens", () => {
  const { limiter } = setup();
  assert.equal(limiter.tryTake("key-a", 6).allowed, false);
  assert.equal(limiter.tryTake("key-a", 5).allowed, true);
});
```

```python
from limiter import Decision, TokenBucket


class FakeClock:
    def __init__(self) -> None:
        self.t = 0.0

    def now(self) -> float:
        return self.t

    def advance(self, ms: float) -> None:
        self.t += ms


def setup(capacity: int = 5, refill_per_second: float = 2):
    clock = FakeClock()
    return clock, TokenBucket(capacity, refill_per_second, clock)


def test_allows_a_burst_up_to_capacity_then_refuses():
    _, limiter = setup()
    assert all(limiter.try_take("key-a").allowed for _ in range(5))
    assert not limiter.try_take("key-a").allowed


def test_refills_at_the_steady_rate():
    clock, limiter = setup()
    for _ in range(5):
        limiter.try_take("key-a")
    clock.advance(1000)
    assert limiter.try_take("key-a").allowed
    assert limiter.try_take("key-a").allowed
    assert not limiter.try_take("key-a").allowed


def test_never_holds_more_than_capacity_after_a_long_idle():
    clock, limiter = setup()
    clock.advance(60_000)
    assert all(limiter.try_take("key-a").allowed for _ in range(5))
    assert not limiter.try_take("key-a").allowed


def test_says_how_long_to_wait():
    _, limiter = setup()
    for _ in range(5):
        limiter.try_take("key-a")
    assert limiter.try_take("key-a") == Decision(allowed=False, remaining=0, retry_after_ms=500)


def test_keeps_each_keys_bucket_separate():
    _, limiter = setup()
    for _ in range(5):
        limiter.try_take("key-a")
    assert limiter.try_take("key-b").allowed


def test_a_refused_request_takes_no_tokens():
    _, limiter = setup()
    assert not limiter.try_take("key-a", 6).allowed
    assert limiter.try_take("key-a", 5).allowed
```

</div>

**Stretch: the shared store.** Move the bucket into Redis behind the same interface, with the
check-and-take as one script, and make `tryTake` async. Keep every test above. Add one more: start
20 calls at once against a bucket of 5, wait for all of them, and assert that exactly 5 were
allowed. Then write the read-then-write version and watch that test fail. That failing test is
deep dive 3 on your own machine.

## Rubric

Score your cold attempt, then the redo seven days later. 30 points in total. Mastered at 24 (80%)
on two cold attempts.

- **Requirements — 4.** Names who is limited (key, account, IP) and asks whether bursts are
  allowed — 2. States non-functional targets with numbers: added latency, accuracy, and that the
  API survives a broken limiter — 2.
- **Estimation — 3.** Turns daily requests into peak checks per second — 1. Sizes counter memory
  and sees that calls per second, not memory, limit the store — 1. Lets the numbers settle a
  decision (one store call per request, sharded) — 1.
- **API — 3.** An internal check call that returns allowed, remaining and wait time — 1. A 429
  with Retry-After in seconds — 1. Knows the RateLimit headers are a draft and treats them as a
  versioned contract — 1.
- **Data model — 3.** Separates rules (rare changes, database, cached) from counters (every
  request, memory) — 2. Counters expire when idle, and the key keeps tiers on one shard — 1.
- **High-level design — 3.** The limiter sits where every request passes before expensive work —
  2. Refused requests never reach the API servers — 1.
- **Deep dive — 5.** Compares at least three counting methods with their costs and picks one for a
  reason tied to the prompt — 2. Finds the read-then-write race between servers — 1. Fixes it with
  one atomic operation, or names the overshoot of local counting — 2.
- **Failure modes — 4.** Says what happens when the store is down — 1. Chooses fail-open or
  fail-closed per rule, with a reason — 2. Bounds the store call with a timeout and alerts on
  fallback — 1.
- **Trade-offs — 3.** States at least three "X or Y" choices with what each costs: algorithm,
  placement, exactness against speed — 3.
- **Communication — 2.** Drives the seven steps in order and says out loud which steps were
  skipped when redirected — 1. Summarises the design in two sentences at the end — 1.

## Further reading

- RFC 6585, *Additional HTTP Status Codes* (2012) — the 429 status:
  https://www.rfc-editor.org/rfc/rfc6585
- RFC 9110, *HTTP Semantics* (2022) — the Retry-After field:
  https://www.rfc-editor.org/rfc/rfc9110
- IETF HTTP APIs working group, *RateLimit header fields for HTTP*, Internet-Draft version 12
  (20 November 2026; a draft, not a standard):
  https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/
- Paul Tarjan, *Scaling your API with rate limiters*, Stripe (2017):
  https://stripe.com/blog/rate-limiters
- Cloudflare, *How we built rate limiting capable of scaling to millions of domains* (2017):
  https://blog.cloudflare.com/counting-things-a-lot-of-different-things/
- Envoy documentation, global rate limiting:
  https://www.envoyproxy.io/docs/envoy/latest/intro/arch_overview/other_features/global_rate_limiting
- NGINX documentation, the request limiting module:
  https://nginx.org/en/docs/http/ngx_http_limit_req_module.html
- AWS API Gateway documentation, throttling requests:
  https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-request-throttling.html
- Redis documentation, the INCR command and its rate limiter pattern:
  https://redis.io/docs/latest/commands/incr/
- Redis documentation, scripting with Lua (atomic execution):
  https://redis.io/docs/latest/develop/programmability/eval-intro/
- GitHub documentation, rate limits for the REST API (an example of today's headers):
  https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
