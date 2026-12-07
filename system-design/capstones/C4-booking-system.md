---
id: "C4"
title: Booking system
part: 5
level: intermediate
prerequisites: ["2.7"]
objectives:
  - Turn a ticketing prompt into requirements and estimates that separate the normal day from the hot event
  - Show why check-then-write sells one seat twice, and stop it with a lock, a conditional update or a database constraint, naming each one's cost
  - Choose a unique constraint for a seat and an exclusion constraint for a time range, and explain why an expiring hold cannot live in a constraint's predicate
  - Design hold-then-pay so that no transaction stays open while a buyer pays, a failed or late payment never leaves a seat sold twice, and a repeated confirm issues one ticket
  - Protect the database in a flash sale with a virtual waiting room, sized with Little's law, and keep the availability search fast without letting it decide a booking
status: draft
last_verified: 2026-12-07
---

**Run this one grill-first.** C4 is home ground: the course's real cases on locking and holds come
from a booking product, so a reader who has built booking will know more here than anywhere else.
Gaps only show under pressure. So after the cold attempt, answer the three Twists and the guided
pass's deep-dive question before opening a single hint, and score yourself on the rubric. Then read
the reference.

## Prompt

> Design a ticketing system for concerts and shows. Fans open an event, pick seats on a seat map and
> pay. Most events sell slowly. A few big ones sell out in minutes.

Set a 45-minute timer. Whiteboard or Excalidraw, no notes.

## Spot the pattern

<details>
<summary>Signals and principle</summary>

**Signals.** "Pick seats" means each unit of stock is named and there is exactly one of it. "Sell
out in minutes" means many people want the same few units at the same moment. "Pay" means time
passes between choosing a seat and owning it.

**Principle: contention on limited inventory.** Many writers race for a fixed set of rows. The
design has three jobs:

1. **One winner per seat, decided where the data lives.** The database, not the app's memory, says
   who got it.
2. **A hold that expires.** The seat is set aside while the fan pays, and comes back on its own if
   they do not.
3. **Admission before contention.** When a million people arrive for 50,000 seats, most of them wait
   in a line in front of the system, not inside it.

The same shape is a hotel room for a night, a flight seat, a stylist's 14:00 or a rental car for a
week. When the stock is a time range instead of a named seat, job 1 changes tool. The reference
covers both.

</details>

## Guided pass

Answer each checkpoint before opening its hint.

**① Requirements.** What must the system do, and which non-functional requirement is the hardest to
meet?

<details>
<summary>Hint</summary>

Split the fan's journey into browse, hold, pay, confirm. The hard one is not speed: it is "a seat
is never sold twice", which must hold under the worst concurrency the system ever sees. Ask how long
a fan may take to pay.

</details>

**② Estimates.** Is the normal day the problem, or the hot event? Put numbers on both.

<details>
<summary>Hint</summary>

Average traffic across all events is small. One event going on sale is not: count the fans arriving
in the first ten minutes, how often each refreshes the seat map, and how many hold attempts land on
the same few thousand rows.

</details>

**③ API.** What are the four or five calls, and which ones change data?

<details>
<summary>Hint</summary>

Reading availability, placing a hold, confirming with a payment, releasing. Which of them may a
client retry after a timeout, and what stops a retry from doing the work twice?

</details>

**④ Data.** What row represents "this seat for this event", and what does the database itself
refuse?

<details>
<summary>Hint</summary>

One row per seat per event, with a status. Then ask: if every line of application code had a bug,
which constraint would still stop two tickets for one seat?

</details>

**⑤ High-level design.** Five or six boxes. Which path must read the primary database, and which
may read a copy?

<details>
<summary>Hint</summary>

The seat map is read thousands of times per booking; it may be a few seconds stale. The hold is the
only place where "available" must be exactly true.

</details>

**⑥ Deep dive.** Two fans tap seat B-14 in the same millisecond. Walk through what your design does,
statement by statement.

<details>
<summary>Hint</summary>

If your answer reads the seat, checks it in code and then writes, it sells B-14 twice. Make the
check and the write one atomic step, or take a lock first, or let a constraint refuse the second.

</details>

**⑦ Failure modes.** The fan's card is declined. The payment succeeds but the confirm request times
out. The payment succeeds after the hold expired. What happens in each?

<details>
<summary>Hint</summary>

Draw the hold as a state machine. Every arrow is a conditional update that names the state it comes
from. A late payment finds the hold no longer in the state it expects.

</details>

## Reference design

<details>
<summary>Open the reference design</summary>

### Requirements

**Functional.**

- A fan sees an event's seat map with each seat available, held or sold.
- A fan holds one to eight seats. The hold lasts ten minutes.
- A fan pays, and on success gets one ticket per held seat.
- A hold that is not paid for in time releases its seats.
- Out of scope: resale, refunds after the event, dynamic pricing, general admission (it comes back
  as a twist).

**Non-functional.**

- **No seat is ever sold twice.** Not "rarely": never, under any concurrency. This decides the
  design.
- A paid fan always gets a ticket or their money back. Money never lands without an outcome.
- A hold or confirm answers within 500 ms at the 99th percentile, so the fan's tap feels decided.
- The seat map may be a few seconds stale. A fan who taps a seat that just went is told at the hold,
  not at payment.
- On a hot on-sale, the system stays up and sells every seat; fans who cannot get in yet wait in a
  visible line instead of seeing errors.

**Estimates** (lesson 0.3's method; assumptions stated, numbers rounded hard).

*Normal day.* Assume 2,000,000 tickets a day across all events. 2,000,000 ÷ 100,000 ≈ 20 a second,
about 200 at peak. Fans browse 50 seat maps for each booking: about 1,000 reads a second, 10,000 at
peak. One relational database on one primary handles this; nothing here is hard.

*The hot event.* A stadium show, 50,000 seats. 1,000,000 fans arrive in the first ten minutes.

- If each refreshes the seat map every five seconds: 1,000,000 ÷ 5 = **200,000 reads a second** on
  one event.
- If each tries three seats over those ten minutes: 3,000,000 ÷ 600 = **5,000 hold attempts a
  second**, all on the same 50,000 rows, most on the best few thousand.

The decision the estimates settle: the normal day needs one database, and the hot event needs that
database protected. The fix is not a bigger database. It is a line in front of it.

### Core entities

- **Event** — one show at one venue, with its on-sale time.
- **Seat** — one seat for one event, with a price and a status. The unit of stock.
- **Hold** — one fan's claim on some seats, with an expiry time.
- **Order** — the purchase: the hold it came from, the amount, the payment reference.
- **Ticket** — the proof of entry, one per seat sold.

The seat belongs to the event, not just the venue: the same physical seat is sold once per show, so
the stock row is "this seat at this event".

### API

```http
GET  /events/{eventId}/seats                 → seat map: [{seatId, section, priceMinor, status}]
POST /events/{eventId}/holds                 {seatIds[]}             → 201 {holdId, expiresAt} | 409 {takenSeatIds[]}
POST /holds/{holdId}/confirm                 {paymentToken}          → 200 {orderId, tickets[]} | 409 hold expired
     Idempotency-Key: <client-generated UUID>
DELETE /holds/{holdId}                       → 204 (release early)
```

The hold is a resource with its own id, so the fan's phone, the payment provider and the expiry job
can all refer to the same thing. Prices travel in the currency's smallest unit (cents, pence, kobo),
as lesson 1.5 stores them. `confirm` carries an idempotency key because it is the call that moves
money, and it is the one a client retries after a timeout.

### High-level design

```mermaid
flowchart LR
  F[Fan app] --> E[Edge:<br/>waiting room]
  E --> A[Booking API]
  A -->|hold, confirm| P[(Primary DB)]
  A -->|seat map| C[Seat-map cache]
  C -. refresh .-> R[(Read replica)]
  A <-->|authorise,<br/>capture| PAY[Payment<br/>provider]
  J[Expiry job] --> P
```

Two paths, two consistency levels. The **booking path** (hold, confirm) reads and writes the
primary, inside short transactions. The **search path** (seat map) reads a cache refreshed from a
replica, and may be seconds behind. The waiting room sits at the edge and only matters on hot
events.

### Data model

```sql
CREATE TABLE seat (
  event_id    uuid   NOT NULL REFERENCES event (id),
  seat_id     text   NOT NULL,                       -- 'B-14'
  price_minor bigint NOT NULL CHECK (price_minor > 0),
  status      text   NOT NULL CHECK (status IN ('available', 'held', 'sold')),
  hold_id     uuid   REFERENCES hold (id),
  held_until  timestamptz,
  PRIMARY KEY (event_id, seat_id)
);

CREATE TABLE hold (
  id         uuid PRIMARY KEY,
  event_id   uuid NOT NULL,
  buyer_id   uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  status     text NOT NULL CHECK (status IN ('held', 'confirmed', 'released', 'expired'))
);

CREATE TABLE ticket (
  id       uuid PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES "order" (id),
  event_id uuid NOT NULL,
  seat_id  text NOT NULL,
  UNIQUE (event_id, seat_id)                         -- the floor: one ticket per seat, ever
);
```

The `order` table holds the hold id (unique), the amount in minor units and the payment reference
(unique). The seat row is denormalised on purpose (lesson 1.4): it copies the hold's expiry so the
hold statement can decide on one row without a join. The `UNIQUE (event_id, seat_id)` on ticket is
the line no bug can cross.

### Deep dive 1: two fans, one seat

Ada and Kemi tap B-14 at the same millisecond. Each request runs on a different app server.

**Approach 1 — check, then write, in app code.** Each server reads B-14, sees `available`, and
writes `held`. Under PostgreSQL's default, Read Committed, both reads see the same committed row,
so both checks pass and both writes land. The second overwrites the first: lesson 1.5's lost
update. Two fans pay for one seat.

> **Say it in the room:** "Reading a status and then writing it is two steps, and two requests can
> fit between them. I need the check and the claim to be one step the database decides."

**Approach 2 — pessimistic lock: `SELECT … FOR UPDATE`.** Each transaction locks the row before
reading it. The database's manual says the lock stops the row being "locked, modified or deleted by
other transactions until the current transaction ends". Kemi's transaction waits; when Ada's
commits, Kemi reads `held` and gets a 409. For a multi-seat hold, lock the seats in one fixed order
(sort the seat ids): the manual's best defence against deadlocks is that every transaction takes its
locks "in a consistent order". `NOWAIT` makes the loser fail at once instead of queueing, which suits
a fan who would rather pick another seat. The cost: every waiter holds a database connection while
it waits, and on a hot seat those waits pile up.

> **Say it in the room:** "I'd lock the seat rows in sorted order, check them, and write, all in one
> short transaction, with NOWAIT so a loser hears 'taken' immediately."

**Reach for it when** the decision needs several reads before the write, such as a rule across rows.
**Not when** thousands of requests hit the same rows: the queue of waiters is the outage.

**Approach 3 — optimistic: make the write conditional.** No lock taken up front. The write itself
says what it expects:

```sql
UPDATE seat
SET    status = 'held', hold_id = $1, held_until = now() + interval '10 minutes'
WHERE  event_id = $2 AND seat_id = $3
  AND  (status = 'available' OR (status = 'held' AND held_until < now()));
-- 1 row updated: the seat is yours.  0 rows: someone else has it.
```

If Ada and Kemi both run it, the database makes Kemi's update wait for Ada's. Then, in the manual's
words, "the WHERE clause is re-evaluated to see if the updated version of the row still matches".
It does not: the status is now `held`. Kemi's update touches 0 rows. The general form is a
`version` column: read it, then write `WHERE version = $read` and bump it; 0 rows means someone
changed the row since you read it. Martin Fowler's catalogue names the pattern: detect the conflict
and roll back, rather than prevent it. The cost: the losing fan retries, and under heavy contention
most attempts lose.

> **Say it in the room:** "The claim is one conditional update. Zero rows updated means the seat
> went; the fan gets a 409 and picks another."

**Reach for it when** a single row decides the outcome and most attempts do not collide. **Not
when** conflicts are the norm and each retry is expensive work.

**Approach 4 — let the database refuse: a constraint.** Even with approach 3, a second code path
(an admin tool, a bulk import, a bug) could write `sold` twice. `UNIQUE (event_id, seat_id)` on the
ticket table means the second ticket insert fails, whatever the code did. A constraint is the only
guard that every writer passes through.

**(Preferred) Approach 3 for the claim, approach 4 as the floor.** For a named seat, one row decides
everything, so a conditional update claims it in one short statement with no lock held between
round trips. The unique constraint on tickets catches every path that forgets the rule. Keep
approach 2 for multi-row rules, and lock in sorted order when you do.

### Deep dive 2: when the stock is a time range

Change the product: a hair salon's booking page. The stock is not "seat B-14" but "Tolu, 14:00 to
15:30". Kemi wants 15:00 to 16:00. No two rows share a key, yet they collide. A unique constraint
cannot see an overlap. PostgreSQL's manual says so directly: unique "is usually unsuitable for range
types. Instead, an exclusion constraint is often more appropriate."

**Approach 1 — pre-cut slots as rows.** Turn the day into fixed 30-minute rows and claim them with
deep dive 1's tools. Simple, but a 90-minute service claims three rows, and every change to slot
length is a data migration.

**Approach 2 — lock the resource, then check for overlap.** `SELECT … FOR UPDATE` on Tolu's row,
query overlapping bookings, insert if none. Correct, but every booking for Tolu queues behind one
lock, and a code path that forgets the lock breaks it.

**Approach 3 — an exclusion constraint.** An exclusion constraint rejects any two rows where every
listed comparison is true; here, "same stylist" and "times overlap":

```sql
CREATE EXTENSION btree_gist;   -- lets a GiST index compare plain ids with =
ALTER TABLE booking ADD CONSTRAINT no_overlap
  EXCLUDE USING gist (stylist_id WITH =, during WITH &&)
  WHERE (status IN ('held', 'confirmed'));
```

`during` is a `tstzrange`, a range of instants; `&&` means "overlaps". The `WHERE` makes it a
partial constraint, so cancelled bookings do not block anything.

There is a trap. Why not write `WHERE (status = 'confirmed' OR held_until > now())`, so expired
holds stop counting? Because an index may only use functions whose result never depends on "the
current time"; the manual calls that being immutable. So the constraint cannot know a hold has
expired. The writer must first mark overlapping expired holds `expired`, then insert, in one
transaction. If two writers race on the same expired hold, both may get past the expiry step
and both try to insert; the constraint still lets only one insert through.

**(Preferred) Approach 3** whenever durations vary. The rule lives in one place, every writer passes
it, and there is no lock to forget. The cost: a GiST index is slower to write than a B-tree, and the
loser gets a constraint error the API must turn into a clean 409.

> **Say it in the room:** "For time ranges I'd put an exclusion constraint on resource and range,
> partial on active statuses. The database refuses the overlap, so no code path can create one."

**Reach for it when** stock is a duration on a resource: rooms, stylists, rental cars. **Not when**
the stock is a count of identical units; that is deep dive 5's general-admission case.

### Deep dive 3: the hold that expires

Ada holds B-14 and opens her banking app to approve the payment. It takes her four minutes.

**Approach 1 — keep the transaction open until she pays.** The lock from deep dive 1 would hold the
seat perfectly. It would also hold a database connection for four minutes per fan. PostgreSQL's
manual names this exactly: holding transactions open "while waiting for user input" is "a bad idea".
At 5,000 hold attempts a second, the connection pool is gone in a blink.

**Approach 2 — a hold row with an expiry, swept by a job.** The hold commits at once, with
`expires_at`. A job runs every minute and frees seats whose hold has lapsed. Simple, but correctness
now depends on the job: if it stalls, seats stay "held" by people who left.

**Approach 3 — lazy expiry, plus the job for tidying.** Make "expired" a fact the reads and writes
work out from the time, not a status someone must set. The hold statement in deep dive 1 already
does this: `status = 'held' AND held_until < now()` counts as free. The seat map does the same. The
job still runs, marking lapsed holds `expired` so the stored status agrees, but nothing waits for it.

**(Preferred) Approach 3.** Correctness never depends on a background job running on time. The job
only makes the data tidy.

A booking product the course draws on works this way: an unanswered booking request holds its time
only while its start is still ahead, and one definition of "holds its time" answers both the
availability search and the booking write. A scheduled job later marks the lapsed request expired.
It runs on one database in one region; nothing about it is proven at stadium scale.

**How long should a hold last?** Little's law (lesson 0.3) answers it: seats sitting in holds = hold
rate × hold time. At a hot on-sale, 25,000 orders over fifteen minutes is about 1,700 holds a
minute; with a ten-minute hold, about 17,000 holds, some 34,000 seats, are "held" at once. That
is two-thirds of the stock, much of it held by fans who will not pay. Shorter holds return stock
faster and fail more slow payers. Shopify, describing its own reservations in May 2026, holds
items "a short hold, e.g. several minutes" once payment starts. Pick a number, then measure how
long real payments take.

> **Say it in the room:** "The hold commits immediately with an expiry. Expiry is computed from the
> clock at read time, so a stalled cleanup job never keeps a seat off sale."

**Reach for it when** a person sits between claim and commit. **Not when** the whole operation is
one request; then a transaction is enough.

### Deep dive 4: the payment fails, or arrives late

Ada's hold has seven minutes left. Three things can go wrong.

```mermaid
sequenceDiagram
  participant F as Fan app
  participant A as Booking API
  participant D as Database
  participant P as Payment provider
  F->>A: confirm(holdId, key)
  A->>P: authorise amount
  P-->>A: authorised
  A->>D: hold held→confirmed, seats→sold, tickets
  D-->>A: committed
  A->>P: capture
  A-->>F: tickets
```

**Approach 1 — charge first, then confirm.** If the hold expired while the bank thought about it,
the seat may be sold to Kemi. Ada has paid for nothing; you refund, and she is angry.

**Approach 2 — confirm first, then charge.** If the charge is declined, the seat is already sold;
you must undo it, and in between it looked sold to everyone.

**Approach 3 — authorise, confirm, capture.** An authorisation places a hold on the fan's money
without taking it; Stripe's docs give the hotel that authorises before check-in and captures at
checkout as the example. So: authorise; then, in one transaction, move the hold from `held` to
`confirmed` *only if it is still held by Ada and unexpired*, mark the seats `sold` and insert the
tickets; then capture. If the conditional update touches 0 rows, the hold expired: cancel the
authorisation and the money is never taken. Declined card? Nothing changed; the hold runs out or the
fan tries another card. Stripe documents an online card authorisation as typically valid for 7 days
(checked 2026-12-07), far longer than any hold.

**(Preferred) Approach 3.** The seat changes owner only after the money is guaranteed, and the money
is taken only after the seat changed owner. Each failure leaves one cheap thing to undo.

Where a payment method cannot authorise separately (a bank transfer, for instance), the order flips:
money arrives first, by a provider callback. Then a late payment against an expired hold must be
caught by the same conditional update and refunded, and that refund path needs its own tests.

> **Say it in the room:** "Authorise, then confirm the hold with a conditional update, then capture.
> If the hold expired, I cancel the authorisation instead of refunding a charge."

### Deep dive 5: the confirm that arrives twice

Ada taps Pay. The request reaches the server, the tickets are written, and the response is lost on
her train. Her app retries. Then she taps again.

**Approach 1 — hope the client does not retry.** It will. Phones, proxies and payment callbacks all
retry, and they are right to.

**Approach 2 — an idempotency key.** The client sends a fresh UUID with each confirm attempt. The
server stores the key with the response, under a unique constraint; a repeat with the same key gets
the stored response. Stripe's API works this way, compares a repeat's parameters with the original
and errors if they differ, and lets keys be pruned after at least 24 hours.

**Approach 3 — a state guard.** Confirm is the move `held → confirmed`. A second confirm finds the
hold already `confirmed`, by this order, and returns the same tickets instead of failing. The ticket
table's unique constraint backs it.

**(Preferred) Approach 3, with approach 2 on the payment call.** The state guard lives in the same
row as the truth, so no key table can drift from it. Pass your own idempotency key to the payment
provider, derived from the hold id, so a retried authorise or capture never charges twice.

> **Say it in the room:** "Confirm is a state transition. A repeat finds the hold already
> confirmed and returns the same tickets. The payment call carries a key derived from the hold."

### Deep dive 6: the hot event

10:00. 1,000,000 fans. 50,000 seats. The estimates said 200,000 seat-map reads and 5,000 hold
attempts a second, piled onto the best rows. Every waiting transaction holds a connection, and
Little's law says connections in use = rate × time each one waits.

**Approach 1 — scale the database.** Replicas help reads, not the writes that decide seats; every
hold still goes to the one primary, on the same rows.

**Approach 2 — rate-limit and reject.** Return 429 above a limit. The database lives, but fans
retry, the retry storm becomes the load, and the fastest clicker wins, which feels unfair.

**Approach 3 — a virtual waiting room.** A line at the edge. Fans queue in arrival order; the room
admits a set number per minute and caps how many are inside at once. Cloudflare's Waiting Room uses
exactly those two limits, total active users and new users per minute, and gives an admitted user an
encrypted cookie that works "like a ticket which indicates entry". Size it with Little's law: if a fan
spends five minutes inside and the database is comfortable with 10,000 active fans, admit 2,000 a
minute. At about two seats an order, 25,000 orders take under fifteen minutes.

**(Preferred) Approach 3.** It turns a spike into a steady flow the normal design already handles,
and the fan sees their place in line instead of an error.

**General admission is different.** With 5,000 identical standing tickets, the naive model is one
counter row, and every buyer updates the same row. Shopify reported in May 2026 that "a single row
with a quantity column couldn't handle the contention." Its fix was one row per unit, a bounded pool
of available rows (capped at 1,000 per item and location), claimed with `SKIP LOCKED` so each buyer
takes a row no one else has locked, and refilled by one replenisher at a time. PostgreSQL's manual
warns that skipping locked rows gives "an inconsistent view of the data", fine for "a queue-like
table", wrong for general reads. Shopify also moved reservations out of a separate in-memory store
into the same database as its inventory ledger, so reserve and claim commit in one transaction.

> **Say it in the room:** "The database is sized for the normal day. For an on-sale, a waiting room
> admits fans at the rate the booking path can take, sized with Little's law."

### Deep dive 7: the seat map against the hold

The seat map is read 200,000 times a second; the hold decides once per tap. Should they read the
same data?

**Approach 1 — the seat map reads the primary.** Always exact, and the primary drowns.

**Approach 2 — the seat map reads a cache, the hold reads the primary.** The map may be seconds
stale, so some taps land on a seat that just went. The hold's conditional update catches it and
returns 409 with the taken seats; the app greys them and suggests the nearest free pair.

**Approach 3 — approach 2, plus pushed updates.** Send seat changes to open maps over server-sent
events or WebSockets (lesson 2.9), so stale taps become rare.

**(Preferred) Approach 2, adding 3 when stale taps hurt conversion.** The search path can be
eventually consistent because it never decides; only the hold decides. Both must use the same
definition of "available", including lazy expiry, or the map shows seats the hold refuses forever.

> **Say it in the room:** "The map is a cache and may lie for a few seconds. The hold is the only
> exact check, and it tells the fan which seats went."

### Final architecture

```mermaid
flowchart LR
  subgraph Edge
    direction TB
    F[Fan app] --> W[Waiting room<br/>admit N/min]
  end
  subgraph Booking
    direction TB
    A[Booking API] --> P[(Primary DB<br/>seat, hold,<br/>order, ticket)]
    J[Expiry job] --> P
  end
  subgraph Search
    direction TB
    C[Seat-map cache] --> R[(Replica)]
    S[Seat updates<br/>push] --> F2[Open maps]
  end
  W --> A
  A --> C
  A <--> PAY[Payment<br/>provider]
  P -. changes .-> S
```

### What each level shows

| Level | The answer shows |
|-------|------------------|
| Mid | Finds the check-then-write race, fixes it with a lock or a conditional update, and adds a hold with an expiry |
| Senior | Puts a constraint under the code path, keeps payment out of the transaction with authorise-confirm-capture, makes confirm idempotent, and sizes holds and admission with Little's law |
| Staff | Separates the search path from the booking path with one shared definition of "available", picks unique or exclusion constraints by the shape of the stock, and states which failures cost money, which cost a fan's patience, and what each would take to monitor |

</details>

## Diff

Put your cold attempt next to the reference. Write down three things the reference has that you
missed, and for each, the failure it prevents. "I forgot the waiting room" is not enough; "without
it, 5,000 hold attempts a second queue on the best rows and exhaust the connection pool" is.

## Twists

**Twist 1 — "Now 100 events go on sale at 10:00 on the same day."**

<details>
<summary>Answer</summary>

Re-run the estimates: 100 hot events is 100 times the hold attempts, and one primary is now the
first limit crossed. Seats of different events never interact, so partition by event: each event's
seats, holds and tickets live together, on one of several database shards (lesson 3.3). A hold
touches one shard and stays a local transaction. The waiting room runs per event. Nothing in the
booking logic changes; only where an event's rows live.

</details>

**Twist 2 — "The database's region goes down mid-sale."**

<details>
<summary>Answer</summary>

Sales stop; they must, because selling from a stale copy is how a seat gets sold twice. Fail over to
a synchronous replica if one exists; with asynchronous replication, the last few seconds of holds may
be missing, so compare them with the payment provider's authorisations and cancel any authorisation
with no confirmed hold. The waiting room keeps fans in line instead of showing errors. Say out loud
that you chose consistency over availability for the booking path, and that the seat map can stay up
from its cache, marked "sales paused".

</details>

**Twist 3 — "Now a booking needs two things at once: a doctor and a room."**

<details>
<summary>Answer</summary>

One exclusion constraint per resource type: the doctor's bookings may not overlap, and the room's may
not either. Write both rows in one transaction, so the booking takes both or neither. Without the
room's constraint, four doctors and two rooms show four free slots and silently double-book a room.
Availability is now an intersection of two calendars, so compute it server-side once and let the
search path and the booking path share it.

</details>

## Build a slice

Build hold-then-confirm for named seats, in TypeScript or Python, against a real PostgreSQL, so that
no seat is ever sold twice under concurrency. Use the reference data model. No mocks for the
database: the race only exists in a real one.

**Interface.**

<div class="code-tabs">

```ts
type HoldResult = { ok: true; holdId: string; expiresAt: Date } | { ok: false; takenSeatIds: string[] };
type ConfirmResult = { ok: true; ticketIds: string[] } | { ok: false; reason: 'expired' | 'not_found' };

interface SeatInventory {
  hold(eventId: string, buyerId: string, seatIds: string[], now: Date): Promise<HoldResult>;
  confirm(holdId: string, paymentRef: string, now: Date): Promise<ConfirmResult>;
  release(holdId: string): Promise<void>;
  expireLapsed(now: Date): Promise<number>;
}
```

```python
from dataclasses import dataclass
from datetime import datetime
from typing import Literal, Protocol

@dataclass
class Held: hold_id: str; expires_at: datetime
@dataclass
class Taken: taken_seat_ids: list[str]
@dataclass
class Confirmed: ticket_ids: list[str]
@dataclass
class Refused: reason: Literal["expired", "not_found"]

class SeatInventory(Protocol):
    async def hold(self, event_id: str, buyer_id: str, seat_ids: list[str], now: datetime) -> Held | Taken: ...
    async def confirm(self, hold_id: str, payment_ref: str, now: datetime) -> Confirmed | Refused: ...
    async def release(self, hold_id: str) -> None: ...
    async def expire_lapsed(self, now: datetime) -> int: ...
```

</div>

`now` is passed in so tests control time; the database's own clock must not decide expiry in the
slice.

**Tests that prove it.** Each runs against a fresh event with 10 seats.

| # | Given | When | Then |
|---|-------|------|------|
| 1 | Seat A-1 available | 50 buyers call `hold` on A-1 concurrently | exactly 1 gets a hold; 49 get `takenSeatIds: ['A-1']` |
| 2 | Seats A-1 and A-2 | buyer X holds [A-1, A-2] while buyer Y holds [A-2, A-1], 100 times concurrently | each round, one buyer holds both, the other holds neither; no deadlock error reaches the caller |
| 3 | 10 seats | 10 buyers each hold a different seat concurrently | all 10 succeed |
| 4 | A-1 held, expiry passed | another buyer holds A-1 | succeeds, before `expireLapsed` has run |
| 5 | A-1 held, expiry passed, reheld by another buyer | first buyer calls `confirm` | refused `expired`; no ticket written |
| 6 | A-1 held | `confirm` called 20 times concurrently with the same hold | every call returns the same ticket ids; one ticket row exists |
| 7 | A-1 held, expiry passes during the run | `confirm` and `expireLapsed` race, 100 times | each round ends confirmed with a ticket or expired with none, never both |
| 8 | Any run of tests 1–7 | count tickets per seat | never more than 1 (also enforced by the unique constraint: try inserting a second ticket by hand and see it fail) |

Stretch: add a `booking` table for a stylist's time ranges with deep dive 2's exclusion constraint,
and write test 1 again with 50 overlapping ranges instead of one seat.

## Rubric

Score your cold attempt, then the redo seven days later. 30 points; mastered at 24 or more (80%) on
two cold attempts.

| Area | Full marks when the answer… | Points |
|------|-----------------------------|--------|
| Requirements | Splits browse, hold, pay, confirm; states "never sold twice" as the hard requirement; sets a hold length and names what is out of scope | 4 |
| Estimation | Separates the normal day from the hot event, with numbers for both, and says which decision the numbers settle | 3 |
| API | Hold as a resource with an expiry; 409 with the taken seats; an idempotency key on confirm | 3 |
| Data model | One row per seat per event with a status; hold and ticket tables; a unique constraint on ticket; money in minor units | 4 |
| High-level design | Separates the search path (cache, may be stale) from the booking path (primary, exact); places the waiting room and the expiry job | 3 |
| Deep dive | Shows the check-then-write race, then fixes it with a named mechanism and its cost; picks unique or exclusion by the shape of the stock; explains why the hold is not an open transaction | 5 |
| Failure modes | Declined card, late payment after expiry, lost confirm response, stalled expiry job: each with what the fan sees and what is undone | 3 |
| Trade-offs | Lock against conditional update, hold length, stale map against load on the primary: each with what it costs and when to choose the other | 3 |
| Communication | States assumptions aloud, drives the time budget, and answers a twist by changing only the part that breaks | 2 |

## Further reading

- PostgreSQL manual (checked 2026-12-07): *Explicit Locking* —
  <https://www.postgresql.org/docs/current/explicit-locking.html>; *SELECT*, the locking clause —
  <https://www.postgresql.org/docs/current/sql-select.html>; *Transaction Isolation* —
  <https://www.postgresql.org/docs/current/transaction-iso.html>; *Constraints* —
  <https://www.postgresql.org/docs/current/ddl-constraints.html>; *CREATE TABLE*, the `EXCLUDE`
  clause — <https://www.postgresql.org/docs/current/sql-createtable.html>; *Range Types* —
  <https://www.postgresql.org/docs/current/rangetypes.html>; *btree_gist* —
  <https://www.postgresql.org/docs/current/btree-gist.html>; *CREATE INDEX* —
  <https://www.postgresql.org/docs/current/sql-createindex.html>.
- Emilie Noel, *Scaling inventory reservations*, Shopify Engineering (2026-05-12) —
  <https://shopify.engineering/scaling-inventory-reservations>.
- George Thomas, *How Waiting Room makes queueing decisions on Cloudflare's highly distributed
  network*, Cloudflare blog (2023-09-20) — <https://blog.cloudflare.com/how-waiting-room-queues>;
  and *Building Waiting Room on Workers and Durable Objects* (2021-06-16) —
  <https://blog.cloudflare.com/building-waiting-room-on-workers-and-durable-objects>.
- Stripe docs (checked 2026-12-07): *Idempotent requests* —
  <https://docs.stripe.com/api/idempotent_requests>; *Place a hold on a payment method* —
  <https://docs.stripe.com/payments/place-a-hold-on-a-payment-method>.
- Martin Fowler, *Optimistic Offline Lock*, Patterns of Enterprise Application Architecture —
  <https://martinfowler.com/eaaCatalog/optimisticOfflineLock.html>.
- Jon Chew, *Avoiding Double Payments in a Distributed Payments System*, Airbnb Engineering (2019) —
  <https://medium.com/airbnb-engineering/avoiding-double-payments-in-a-distributed-payments-system-2981f6b070bb>.
