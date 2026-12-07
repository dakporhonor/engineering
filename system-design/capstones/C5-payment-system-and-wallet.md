---
id: "C5"
title: Payment system and wallet
part: 5
level: intermediate
prerequisites: ["2.8"]
objectives:
  - Record every movement of money as a double-entry ledger of immutable entries, with balances derived from them
  - Make charges, refunds and incoming provider notifications safe to repeat, with idempotency keys and a guarded state machine
  - Handle a call to a payment provider whose outcome is unknown, without charging twice or losing a payment
  - Keep a wallet balance correct under concurrent debits and holds, with a row lock or a conditional update
  - Reconcile the ledger against a provider's settlement report, and correct a difference without editing history
  - Estimate a payment system's write rate and storage, and say which design decision the numbers settle
status: draft
last_verified: 2026-12-07
---

:::tip[Home ground: this capstone runs grill-first]
C5 is home ground. If you have shipped a payment flow of any size (a checkout, a deposit, a top-up),
you already know things here, and the gaps only show under pressure. So before the cold attempt,
answer these out loud about a money flow you built. Point at the line of code or the database rule
that does the job, not at what you meant to do.

1. Where does an amount become a whole number, and what happens to an amount with three decimal
   places?
2. Two requests take money from the same balance at the same moment. What stops the second one?
3. Your provider sends the same "paid" notification twice, ten minutes apart. What happens the
   second time? And if the amount in it is not the amount you asked for?
4. Your call to the provider times out. Is the customer charged? How does your system find out?
5. Which money rules does the database itself refuse to break, rather than your code?
6. A balance is wrong tomorrow. How do you prove which movement made it wrong?

Write down each one you could not answer with a place in the code. Those are what this capstone is
for. Then do the cold attempt.
:::

:::note[Key terms]
- **Minor units** — a currency's smallest unit, such as cents, pence or kobo, stored as a whole number.
- **Idempotency key** — a unique value the client sends with a request, so the server can recognise a retry and return the first result instead of doing the work again.
- **Ledger** — the record of every movement of money, kept as entries that are only ever added, never changed.
- **Double entry** — every movement is written as at least two entries, money out of one account and into another, that add up to zero.
- **Journal transaction** — one movement of money: the group of entries that are written together and sum to zero.
- **Derived balance** — a balance worked out by adding up an account's entries, rather than a number edited in place.
- **Payment provider** — the outside company that moves money on cards and bank rails for you (Stripe is a well-known example).
- **Webhook** — an HTTP request the provider sends to your server to say something happened, such as "this payment succeeded".
- **State machine** — a fixed list of states a payment can be in, and the only moves allowed between them.
- **Unknown outcome** — a call that timed out or failed in a way that does not tell you whether the work happened.
- **Hold** — money set aside from a balance for a payment not yet final, so it cannot be spent twice.
- **Row lock** — a lock on one database row that makes other transactions wanting to change it wait.
- **Conditional update** — an update whose `WHERE` clause carries the rule, so it changes nothing when the rule fails.
- **Settlement report** — the provider's file listing every payment, refund and fee in each payout it sent to your bank.
- **Reconciliation** — matching your ledger against an outside record, line by line, and explaining every difference.
:::

## 1. Prompt

> Design the payments backend for a mobile wallet. Users top up their wallet from a card or a bank
> transfer, pay merchants from their wallet balance, and get refunds. Merchants see their balance
> and withdraw it to their bank. Money must never be charged twice or lost.

Forty-five minutes, on a whiteboard or in Excalidraw, before reading further.

## 2. Spot the pattern

<details>
<summary>Signals and principle</summary>

**Signals.**

- "charge", "top up", "refund" → a call to an outside provider that can time out, and a request the
  client will retry. That is **idempotency**.
- "balance", "pay merchants", "withdraw" → money moves between accounts, and a balance must be
  explainable. That is a **ledger** with double entry.
- "never charged twice or lost" → correctness beats speed and beats availability. A request that
  cannot be made safe is refused, not guessed.
- "card or bank transfer" → someone else's system holds half the truth. That is
  **reconciliation**.

**Principle.** Every movement of money is recorded once, as entries that sum to zero and are never
edited; every action that moves money can be repeated safely; and the record is checked against the
outside world on a schedule, because your system will be wrong in ways you did not predict.

This is lesson 2.8's material under load: lesson 2.6's idempotency, lesson 2.7's concurrency control
and lesson 1.5's minor units, all in one design.

</details>

## 3. Guided pass

Answer each checkpoint before opening its hint.

**Requirements.** What is in scope, and which non-functional target matters more than speed here?

<details>
<summary>Hint</summary>

In: top-up, wallet payment to a merchant, refund, balance and history, merchant withdrawal. Out:
currency exchange, loans, fraud scoring (name them, park them). The targets: no money created or
lost (every movement explained), no double charge under retries, a balance a user can trust the
moment a payment is confirmed. Strong consistency on balances; availability comes second. Ask how
many movements a day, and whether one currency or many.

</details>

**Estimates.** How many money movements per second at peak, and does it fit one database?

<details>
<summary>Hint</summary>

Turn the daily count into a peak rate (lesson 0.3). Then ask what each movement writes: a payment
row, two to four ledger entries, an idempotency row. A few hundred short write transactions a second
fits one relational primary. The number that matters more is how often one *row* is written: a busy
merchant's balance is a single row.

</details>

**API.** Which calls change money, and what does each need from the client to be safe to retry?

<details>
<summary>Hint</summary>

Every call that moves money takes an `Idempotency-Key` header. Amounts travel as integers in minor
units with a currency code. Reads (balance, history) need no key. One call is not yours: the
provider's webhook.

</details>

**Data.** Where does a balance come from?

<details>
<summary>Hint</summary>

From entries. A balance column alone cannot answer "why is it this number?". Entries that are only
ever added, grouped into transactions that sum to zero, can. A cached balance is allowed if it is
written in the same database transaction as the entries.

</details>

**High-level design.** Which boxes, and which of them talks to the outside world?

<details>
<summary>Hint</summary>

The payments API and its database; the provider (outbound calls and inbound webhooks); a worker that
processes webhooks off a queue; a reconciliation job. Keep the database transaction short: never hold
it open across a call to the provider.

</details>

**Deep dive.** Which part breaks first if you get it wrong?

<details>
<summary>Hint</summary>

Pick from: the provider call that times out, the webhook delivered twice or out of order, two debits
on one balance at once. Each has a cheap wrong answer that passes every test on a quiet day.

</details>

**Failure modes.** The provider is down for an hour. The webhook receiver is down for an hour. A
balance is off by 500. What does each look like, and what fixes it?

<details>
<summary>Hint</summary>

Provider down: top-ups stay pending or are refused; wallet-to-merchant payments still work, because
they never leave your database. Receiver down: the provider retries; you dedupe when they arrive, and
a job asks the provider about anything pending too long. Balance off: the invariant check finds it;
the fix is a new correcting entry, never an edit.

</details>

## 4. Reference design

<details>
<summary>Open only after the guided pass</summary>

### Requirements

**Functional.**

- Top up a wallet from a card or bank transfer, through an external payment provider.
- Pay a merchant from the wallet balance.
- Refund a payment, in full or in part.
- Show a balance and a history of movements.
- Hold money for a payment that is not final yet (an order waiting to be accepted), then capture or
  release it.
- Merchants withdraw their balance to a bank.

**Non-functional.**

- **No money created or lost.** Every balance is explained by its entries; every movement sums to
  zero.
- **No double effect under retries.** A retried top-up, payment or refund changes money once.
- **Consistent balances.** A payment the user saw confirmed is in the balance at once. Read your own
  write, always.
- **Auditable.** Nothing about money is edited or deleted; mistakes are corrected by new entries.
- **Latency.** Wallet payments in well under a second. Top-ups wait on the provider, so the app shows
  "processing" rather than blocking.
- **Availability second.** When the system cannot be sure, it refuses or waits. A wrong balance costs
  more than a "try again".

**Estimates** (this course's assumptions, not a company's numbers).

| Quantity | Working | Result |
|---|---|---|
| Money movements | 20 million users, 5 million movements a day | 5,000,000 / 86,400 ≈ 58 a second |
| Peak | 5× average | ≈ 300 a second |
| Balance and history reads | 10× writes | ≈ 3,000 a second at peak |
| Rows per movement | payment, journal transaction, 2–4 entries, idempotency record | about 6 rows of about 200 bytes ≈ 1.2 KB |
| Storage | 5 million × 1.2 KB | ≈ 6 GB a day, ≈ 2.2 TB a year |
| Calls in flight to the provider | top-ups at 100 a second × 2 seconds (Little's law) | ≈ 200 at once |

What the numbers settle. Three hundred short write transactions a second fits one relational
primary, so the design starts on one database and gets transactions, constraints and row locks for
free. Storage grows by terabytes a year and is kept for years, so entries are partitioned by time and
old partitions archived. The provider calls settle one rule: with about 200 calls in flight, a
database transaction held open across the call would need 200 connections doing nothing (lesson 1.5),
so the call happens *between* transactions. The number to watch is not total load but load on one
row: a busy merchant's balance.

### Core entities

- **Account** — a named pot of money in one currency: a user's available wallet, a user's held
  money, a merchant's balance, and system accounts that stand for the outside world (money the
  provider owes us, fees paid).
- **Journal transaction** — one movement: a top-up, a payment, a refund, a hold, a reversal.
- **Entry** — one line of a journal transaction: an account and a signed amount.
- **Payment** — a charge through the provider, with its state (pending, succeeded, failed) and the
  provider's reference.
- **Refund** — money returned against a payment, with its own state.
- **Hold** — money moved aside for a payment not final yet.
- **Idempotency record** — a client key, a fingerprint of the request and the saved response.
- **Provider event** — a webhook we received, by the provider's event ID.

The split that matters: the **payment** is the story of talking to the provider; the **ledger** is
the record of what money moved. A payment becoming "succeeded" *causes* a journal transaction. It is
not one.

### API

```bash
# Top up from a card, through the provider
curl -X POST https://api.example.com/v1/top-ups \
  -H "Idempotency-Key: 6f1c2b7e-4a0d-4c1e-9f55-0d2a8e3b9c41" \
  -H "Content-Type: application/json" \
  -d '{"wallet_id": "w_42", "amount_minor": 500000, "currency": "XTS", "payment_method_id": "pm_9"}'
```

```http
HTTP/1.1 202 Accepted

{"top_up_id": "tu_77", "status": "pending", "amount_minor": 500000, "currency": "XTS"}
```

`XTS` is the currency code ISO 4217 reserves for testing; a real code goes in its place.

| Call | Moves money? | Key required |
|---|---|---|
| `POST /v1/top-ups` | yes, through the provider | yes |
| `POST /v1/payments` (wallet to merchant) | yes, inside the ledger | yes |
| `POST /v1/payments/{id}/refunds` | yes | yes |
| `POST /v1/holds`, `POST /v1/holds/{id}/capture`, `POST /v1/holds/{id}/release` | yes | yes |
| `POST /v1/withdrawals` | yes, through the provider | yes |
| `GET /v1/wallets/{id}` | no: returns `available_minor` and `held_minor` | no |
| `GET /v1/wallets/{id}/entries?cursor=…` | no: paginated history | no |
| `POST /webhooks/provider` | the provider calls us | the event ID is the key |

Three choices worth saying aloud. Amounts are integers in minor units with a currency code, always
together. A top-up answers with the status it knows: `succeeded` when the provider answered in time,
otherwise `202` and `pending` (the response above), because the truth arrives later. And reusing a key
with a different body is an error, not a new request.

### High-level design

```mermaid
flowchart LR
  App["Apps"] --> Core
  subgraph Core["Payments service"]
    direction TB
    API["Payments API"] --> DB[("Ledger<br/>database")]
    WK["Webhook<br/>receiver,<br/>queue, worker"] --> DB
  end
  Core -- "charge,<br/>query" --> P["Payment<br/>provider"]
  P -- "webhook" --> Core
```

The life of one top-up of 5,000.00, which is `500000` in minor units:

1. The app sends `POST /v1/top-ups` with a fresh idempotency key.
2. The API, in one short transaction, saves the idempotency record and a payment row in `pending`
   with our own reference. Commit.
3. The API calls the provider with that reference and its own idempotency key. No transaction is
   open.
4. The provider answers "succeeded". In a second transaction, the API moves the payment to
   `succeeded`, writes a journal transaction (provider clearing −500000, user wallet +500000), and
   saves the response on the idempotency record. Commit. The app sees the new balance.
5. Seconds later the provider's webhook says the same thing. The worker finds the payment already
   `succeeded` and does nothing.

Step 4 and step 5 race, and either may arrive first. That is fine, because both go through the same
guarded move from `pending` to `succeeded`, and only one can make it.

### Data model

```sql
CREATE TABLE accounts (
  id             bigint PRIMARY KEY,
  owner_id       bigint,
  kind           text     NOT NULL,
  currency       char(3)  NOT NULL,
  balance_minor  bigint   NOT NULL DEFAULT 0,
  allow_negative boolean  NOT NULL DEFAULT false,
  CHECK (allow_negative OR balance_minor >= 0)
);

CREATE TABLE journal_transactions (
  id          bigint PRIMARY KEY,
  kind        text        NOT NULL,
  payment_id  bigint,
  reverses_id bigint REFERENCES journal_transactions (id),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE entries (
  id                     bigint PRIMARY KEY,
  journal_transaction_id bigint  NOT NULL REFERENCES journal_transactions (id),
  account_id             bigint  NOT NULL REFERENCES accounts (id),
  amount_minor           bigint  NOT NULL CHECK (amount_minor <> 0),
  currency               char(3) NOT NULL,
  created_at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX entries_by_account ON entries (account_id, created_at);

CREATE TABLE payments (
  id                 bigint PRIMARY KEY,
  our_reference      uuid    NOT NULL UNIQUE,
  provider_reference text    UNIQUE,
  wallet_account_id  bigint  NOT NULL REFERENCES accounts (id),
  amount_minor       bigint  NOT NULL CHECK (amount_minor > 0),
  currency           char(3) NOT NULL,
  status             text    NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed')),
  refunded_minor     bigint  NOT NULL DEFAULT 0,
  CHECK (refunded_minor BETWEEN 0 AND amount_minor)
);

CREATE TABLE idempotency_records (
  client_id     bigint NOT NULL,
  key           text   NOT NULL,
  request_hash  text   NOT NULL,
  status        text   NOT NULL CHECK (status IN ('in_progress', 'done')),
  response_code int,
  response_body jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (client_id, key)
);

CREATE TABLE provider_events (
  provider_event_id text PRIMARY KEY,
  payload           jsonb NOT NULL,
  received_at       timestamptz NOT NULL DEFAULT now(),
  processed_at      timestamptz
);
```

Refunds and holds follow the same shape as payments: an amount above zero, a status with a fixed
list, and a link to what they act on. Entries are partitioned by `created_at` at the storage numbers
above.

What the database enforces and what it cannot. One row's rules are checks: no zero entry, no
negative wallet, no refund above the payment. Uniqueness stops a second payment for one reference
and a second processing of one webhook. "Every journal transaction sums to zero" spans rows, so the
code that writes a transaction checks it before commit, and a nightly job checks it again across the
whole ledger.

### Deep dives

#### Deep dive 1: what type holds an amount?

A top-up of 5,000.50 arrives. What do you store?

1. **A float.** Binary floating point cannot hold 0.1 exactly, so sums drift and "paid equals owed"
   becomes a question about rounding. Ruled out.
2. **A decimal type.** Exact, but slower than integers, and it tempts code to carry fractions of the
   smallest unit that no one can pay.
3. **An integer in minor units, with its currency code** *(Preferred)*. 5,000.50 is `500050` in a
   currency with two decimal places (100 cents, pence or kobo); currencies with no minor unit store
   the whole amount. `bigint`, never a 4-byte integer, because running totals grow. Conversion happens
   only at the edges: a decimal string from a provider is parsed as text, and an amount with more
   decimal places than the currency allows is refused, not rounded. Rounding there would quietly
   change what someone owes.

> **Say it in the room:** "Every amount is an integer in the currency's smallest unit, with its
> currency code beside it. Decimals exist only at the edges, and an amount that doesn't fit is
> refused, not rounded."

**Reach for it when** money is added, compared or split. **Not when** you hold a rate, such as an
exchange rate or a percentage: that is not money, and it may need more precision. Apply it to an
amount, then round once, with a stated rule.

#### Deep dive 2: how is money recorded?

A user says their balance is 300 short. Can you prove what happened?

1. **A balance column, updated in place.** One `UPDATE` per movement. Fast, and there is no history:
   once the number is wrong, nothing says why.
2. **A balance column plus a log of movements.** Better, but the log and the balance are two truths.
   When they disagree, which one wins?
3. **A double-entry ledger, balances derived from it** *(Preferred)*. Each movement is one journal
   transaction of at least two entries that sum to zero: a wallet payment of 2,000 writes wallet
   −200000 and merchant +200000. Entries are only ever added. A balance is the sum of an account's
   entries; Martin Fowler's accounting patterns describe exactly this, and add that the current
   value may be cached in a field. Here the cache is `accounts.balance_minor`, updated in the *same*
   database transaction as the entries, so the two cannot drift without a bug. A nightly job
   recomputes each balance from entries and alerts on any difference.

Accounts that stand for the outside world, such as "money the provider owes us", carry the opposite
sign to users' money, so the whole ledger sums to zero. Money never appears from nowhere: a top-up
comes *from* the provider-clearing account.

Real payment platforms are built this way. Stripe describes its Ledger as "an immutable log of
events" on double-entry bookkeeping, processing five billion events a day (as of February 2024).
Uber's payments platform writes "money orders" that can never be changed and validates that all
entries in each one sum to zero before commit (as of August 2026).

> **Say it in the room:** "Balances aren't stored truth, they're derived. Each movement is a journal
> transaction whose entries sum to zero, and nothing is ever edited. I cache the balance on the
> account row, in the same transaction, and a job proves the cache against the entries."

**Reach for it when** money moves between parties and someone will ask why a number is what it is.
**Not when** you are counting something that is not money, such as loyalty points with no cash
value; a counter may do, though many teams use a ledger there too.

#### Deep dive 3: idempotency on our own API

The app sends a refund. The phone loses signal before the answer arrives. The app retries. Do you
refund twice?

Stripe's engineering blog names three places a request can fail: before it reaches the server,
midway through the work, or after the work succeeded but before the answer got back. The client
cannot tell the three apart. Only the server can.

1. **Disable the button.** Stops a double tap. Does nothing for a retry after a lost answer.
2. **A unique constraint on a client reference in the refunds table.** Stops a second row, but the
   retry gets an error instead of the first answer, and it only works where one table holds the
   whole effect.
3. **An idempotency record, claimed first** *(Preferred)*. The client sends a key with every call
   that moves money. The server inserts the record before doing any work:

```sql
INSERT INTO idempotency_records (client_id, key, request_hash, status)
VALUES (:client_id, :key, :request_hash, 'in_progress')
ON CONFLICT (client_id, key) DO NOTHING
RETURNING key;
```

A row back means this request owns the key: do the work. No row means the key exists, so read it.
`done` with the same hash: return the saved response, without doing anything. `in_progress`: answer
`409 Conflict`, and the client retries later with the *same* key. A different hash: the key was
reused for a different request, which is a client bug, so return an error. Stripe's API behaves the
same way: it compares a retry's parameters with the original's and errors if they differ, and keeps
keys for at least 24 hours (checked 2026-12-07).

For a wallet payment, which never leaves the database, the claim, the journal transaction and the
saved response commit in **one** transaction. Either all of it happened or none did. Calls through
the provider cannot do that; deep dive 4 handles them.

> **Say it in the room:** "Every call that moves money takes an idempotency key. I claim the key
> before the work and save the response with it, so a retry gets the first answer, and a key reused
> with a different body is rejected."

**Reach for it when** a request has an effect a retry must not repeat. **Not when** the request is a
read, or already idempotent by its shape, like "set the nickname to Ada".

#### Deep dive 4: calling the provider when the outcome is unknown

The top-up request to the provider times out after ten seconds. Was the card charged?

You do not know. Stripe's own error guide says a network error or a `500` leaves the outcome
"indeterminate": the work may have happened.

1. **Retry with a new request.** If the first one went through, the user pays twice. Ruled out.
2. **Mark the payment failed.** If the first one went through, the user paid and their wallet shows
   nothing. Ruled out: that is money lost from the user's view.
3. **Save first, call between transactions, and on doubt ask before retrying** *(Preferred)*.

```mermaid
sequenceDiagram
  participant API as Payments API
  participant DB as Ledger database
  participant P as Provider
  API->>DB: payment pending, our_reference (commit)
  API->>P: charge, key = our_reference
  P--xAPI: timeout
  Note over API,DB: payment stays pending
  API->>P: query by our_reference
  alt provider has it
    P-->>API: succeeded or failed
    API->>DB: record result + ledger (commit)
  else provider never saw it
    API->>P: retry charge, same key
  end
```

The payment row with our reference is committed *before* the call, so a crash after the call still
leaves a trace. The reference doubles as the idempotency key we send to the provider, so a retry
with the same key cannot charge twice. No database transaction is open during the call (the
estimate showed why). On a timeout the payment stays `pending`. A recovery job picks up payments
pending longer than a few minutes, queries the provider by our reference, and moves them to
`succeeded` or `failed`. It retries only with the same key, and only inside the provider's key
window; Stripe's advice is to stop retrying after 24 hours and reconcile instead (checked
2026-12-07). Errors split two ways: a clear refusal ("card declined") is final, and goes to `failed`.
A timeout or a `5xx` is a doubt, and stays `pending`.

> **Say it in the room:** "A timeout isn't a failure, it's an unknown. The payment stays pending, a
> job asks the provider by our reference, and the only retry is with the same idempotency key."

**Reach for it when** any call moves money in someone else's system. **Not when** the provider
offers neither idempotency keys nor a status query. Then you cannot retry safely at all, and doubtful
payments go to a person.

#### Deep dive 5: webhooks, twice and out of order

The provider's webhook says "payment succeeded". It arrives twice. A "refund succeeded" for the same
payment arrives before it. And someone who is not the provider could post to the same URL.

The provider's documentation says it outright: an endpoint "might occasionally receive the same
event more than once", and delivery order is not guaranteed. Stripe retries a failed delivery for up
to three days in live mode (checked 2026-12-07), so a receiver that was down gets a burst later.

1. **Trust the payload and apply it inline.** A duplicate applies twice, a forged request moves
   money, and slow processing makes the provider time out and send it again.
2. **Dedupe by event ID, then apply.** Fixes duplicates. Does nothing for order or for a payload
   that disagrees with what we asked for.
3. **Verify, record, acknowledge, then apply through the state machine** *(Preferred)*. The
   receiver checks the signature over the raw body and rejects stale timestamps. It inserts the
   event ID into `provider_events`; a conflict means "seen it", so answer `200` and stop. Otherwise
   it answers `200` quickly and puts the event on a queue. The worker then checks the event against
   our record: the reference must match a payment we created, and the **amount and currency must
   equal ours**. A mismatch is not applied; it opens a case for a person. Then the change goes
   through the same guarded move as everywhere else (deep dive 6). An event that cannot apply yet,
   such as a refund for a payment still `pending` on our side, makes the worker ask the provider for
   the payment's current state and apply that first. The event is a hint; the provider's current
   state is the truth.

> **Say it in the room:** "Webhooks are at-least-once and unordered. I verify the signature, store
> the event ID with a unique key, acknowledge fast and process from a queue. Each event is checked
> against our own amount, and goes through the state machine, so a duplicate or a late one is a
> no-op."

**Reach for it when** you accept any notification about money. **Not when** the notification moves
no money and losing one is harmless, such as a "receipt viewed" event.

#### Deep dive 6: the payment state machine

Both the API (deep dive 4) and the worker (deep dive 5) want to mark one payment `succeeded`. Who
wins, and what stops a late `failed` from undoing it?

```mermaid
stateDiagram-v2
  direction LR
  [*] --> pending
  pending --> succeeded
  pending --> failed
  succeeded --> succeeded: refund adds to refunded_minor
  failed --> [*]
  succeeded --> [*]
```

1. **Set the status from whatever arrived last.** A late `failed` overwrites `succeeded`, and the
   user's money vanishes from the record.
2. **Read the status, check it in code, then write.** Two writers both read `pending`, and both write
   a journal transaction. That is lesson 1.5's lost update, with money in it.
3. **A conditional update that is the transition** *(Preferred)*:

```sql
UPDATE payments SET status = 'succeeded'
WHERE id = :payment_id AND status = 'pending';
```

The same database transaction writes the journal transaction only if this changed one row. Zero rows
means someone else already moved it, so do nothing. `succeeded` and `failed` are terminal: nothing
moves out of them. A refund never changes the payment's status. It is its own record with its own
`pending → succeeded | failed`, and on success it adds to `refunded_minor`, which the check
constraint keeps at or below the payment's amount. A full refund is the case where the two are
equal. A "failed" event for a payment we hold as `succeeded` is not a transition at all: it is a
disagreement with the provider, and it goes to a person.

> **Say it in the room:** "Status changes are conditional updates, `WHERE status = 'pending'`. Only
> one writer can win, terminal states never move, and money is written in the same transaction as
> the winning move."

**Reach for it when** more than one path can change the same payment. **Not when** the object has
one writer and no money hangs on its state.

#### Deep dive 7: a balance under concurrency, and holds

A user with 3,000 in their wallet pays two merchants 2,000 each, from two phones, at the same moment.
Both requests read 3,000. Both pass the check.

1. **Read the balance, check in code, write.** Both pass; the wallet goes to −1,000. The check
   constraint on `balance_minor >= 0` catches it, but the user gets an ugly error instead of a clear
   "insufficient funds". Use the constraint as the backstop, not as the check.
2. **A conditional update.** The rule lives in the `WHERE` clause:

```sql
UPDATE accounts SET balance_minor = balance_minor - :amount
WHERE id = :wallet AND balance_minor >= :amount;
```

PostgreSQL's documentation explains why this is safe at its default isolation level: the second
updater waits for the first to commit, then re-checks its `WHERE` clause against the *new* row. It
sees 1,000, the condition fails, zero rows change: insufficient funds. Right when a movement changes
one balance that can run out, and the other side is an account allowed to go negative.

3. **Lock the rows, then write** *(Preferred)*. A wallet payment changes two balances, the wallet's
   and the merchant's, plus the entries, and all of it must agree. Locking both rows makes the check
   and the writes one unit:

```sql
BEGIN;
SELECT id, balance_minor FROM accounts
WHERE id IN (:wallet, :merchant) ORDER BY id FOR UPDATE;
-- check the wallet's balance in code, then:
INSERT INTO journal_transactions ...;
INSERT INTO entries ...;           -- wallet -amount, merchant +amount
UPDATE accounts ...;               -- both cached balances
COMMIT;
```

Locking in a fixed order, by ID, means two transfers between the same pair in opposite directions
cannot each hold one lock and wait for the other.

**Holds.** A hold is a journal transaction like any other: it moves money from the user's available
account to the user's held account. "Available" is what the user can spend; "held" is what they
cannot. Capture moves the held money to the merchant; release moves it back. Each is a movement that
sums to zero, so a hold can never be spent twice, and a forgotten hold shows up as a held balance
that never returns to zero. Holds carry an expiry, and a job releases expired ones.

**The hot row.** Every payment to one busy merchant locks that merchant's balance row. If each lock
is held for about 5 ms (this course's assumption), that row takes at most about 200 payments a second,
however many servers you add. The fix is to stop writing that row on every payment: split the
merchant's balance into several sub-accounts and spread credits across them, or credit the merchant
from a queue in batches. Both trade a balance that is exact this millisecond for throughput, and the
merchant's balance may lag by a few seconds. A user's own wallet stays exact.

> **Say it in the room:** "A payment locks both balance rows in ID order, checks, then writes the
> entries and both balances in one transaction. When only one balance can run out, the rule can sit
> in the update's `WHERE` clause instead. The database check that no balance goes
> negative is the backstop. A hot merchant row gets split into sub-accounts."

**Reach for it when** money leaves a balance that can run out. **Not when** the account may go
negative by design, such as the provider-clearing account. Those carry `allow_negative` and skip the
check.

#### Deep dive 8: reconciliation

Every top-up looked fine. A month later, the bank shows 1,200 less than the ledger says the provider
paid out. Where did it go?

The provider holds half the truth. Its settlement report lists each payout to your bank and every
payment, refund and fee inside it; Stripe's payout reconciliation report, for example, gives an
itemised row per transaction with its gross, fee and net amounts (checked 2026-12-07).

1. **Trust the webhooks.** Webhooks get lost, arrive after a receiver was down, or never fire for an
   adjustment the provider made by hand. Nothing would notice.
2. **Compare daily totals.** Says *that* something is wrong, never *which* payment.
3. **Match line by line, then explain every difference** *(Preferred)*. A daily job loads the
   provider's report and matches each line to a payment by our reference, which we sent with every
   charge. Every line ends in one of four buckets: matched; ours but not theirs (a payment we think
   succeeded that they never took); theirs but not ours (a charge we never recorded, perhaps from a
   lost webhook); or the amounts differ. Fees are booked as their own entries to a fee account, so
   gross, fee and net all match. Each unmatched line becomes a case. A case is closed by a new
   correcting journal transaction, never by editing an entry. The provider-clearing account is the
   alarm: once a payout settles, it should return to zero for those payments. Stripe calls these
   "clearing" accounts, and a leftover balance in one means money stuck or misrouted.

Two traps. The report arrives on its own schedule, so a payment from 23:59 may sit in tomorrow's
file; match by reference, not by date. And the provider's file may write amounts as decimals in the
major unit, so it goes through the same edge converter as any other incoming amount.

> **Say it in the room:** "Every day I match the provider's settlement report against the ledger by
> our own reference. Every line is matched or becomes a case, and a case is closed with a correcting
> entry. The clearing account should return to zero, and when it doesn't, something is stuck."

**Reach for it when** money passes through any system you do not own. **Not when** the money never
leaves your own ledger, such as a wallet-to-merchant payment; the invariant check covers that.

#### Deep dive 9: money never silently changes

A support agent finds a top-up of 5,000 booked as 50,000. The tempting fix is one `UPDATE` on the
entry. Why not?

1. **Edit the entry.** The balance is right again, and nothing records that it was ever wrong, who
   changed it, or why. Every report already sent now disagrees with the ledger.
2. **Delete it and write a new one.** Same problem, with a gap in the history.
3. **Reverse and re-book** *(Preferred)*. Martin Fowler calls it a reversal adjustment: "For each
   entry that needs to be adjusted you create two new entries", one that cancels the original and
   one with the correct amount. The original stays, marked as reversed (`reverses_id`). Uber's
   platform does the same: an order once written cannot change, and "we write additional money
   orders to capture the adjustment".

The same rule runs everywhere in this design. Amounts are never rounded at the edge, they are refused.
Every journal transaction sums to zero before it commits. Every cached balance is checked nightly
against its entries. Every correction is a new entry, with who made it and why. The result is that
the system can be wrong, but it cannot be wrong *quietly*.

> **Say it in the room:** "Nothing about money is ever updated or deleted. A mistake is fixed by a
> reversal and a new entry, so the history shows the error and the fix."

**Reach for it when** any record of money changes. **Not when** the data is a draft that has not
moved money yet, such as an unpaid basket.

### Final architecture

```mermaid
flowchart TB
  App["Wallet and merchant apps"] --> API["Payments API<br/>idempotency keys"]
  API --> DB[("Accounts, entries, payments,<br/>holds, keys, events")]
  API -- "charge, refund, query" --> P["Payment provider"]
  P -- "webhook" --> WK["Webhook receiver<br/>verify, dedupe, queue, worker"]
  WK --> DB
  DB --> OB["Outbox to notifications"]
  JOBS["Scheduled checks<br/>recovery, reconciliation, invariants"] --> DB
  JOBS --> P
  JOBS --> CASE["Cases for a person"]
```

Drawn top to bottom: left to right it would not fit the page. What the final design adds to the
high-level one. An **outbox**: the "payment succeeded" event for
notifications is written in the same transaction as the ledger, and sent afterwards, so the user is
never told about money that did not commit. A **recovery job** for payments pending too long. A
**reconciliation job** and an **invariant check**, both feeding **cases** that a person closes with
correcting entries.

Honest about scale. This runs on one relational primary with a synchronous replica, at a few hundred
movements a second. Past that, the ledger is split by account across several databases, and a
transfer between accounts on different databases can no longer be one transaction. That is a
different design (a saga with compensating entries, lesson 3.4), and it is worth saying in
the room that you would delay it as long as the numbers allow.

### What each level shows

| Level | The answer shows |
|-------|------------------|
| Mid | Integer minor units, a balance that cannot go negative under two requests at once, idempotency keys on charges, and webhooks deduped by event ID. |
| Senior | A double-entry ledger with derived balances and reversals; the unknown outcome handled with save-first, query-then-retry; webhooks checked for amount and pushed through a guarded state machine; reconciliation by reference, with the hot-merchant row named and costed. |
| Staff | Sets the rules every team that touches money follows (no edits, no floats, every money call keyed, every amount validated at the edge), says how each is enforced (database checks, invariant jobs, review), defines who closes reconciliation cases and how fast, and says when to leave one database and what that costs. |

</details>

## 5. Diff

Put your cold attempt next to the reference. Write down three things the reference has that your
attempt missed, and for each one, the failure it prevents: what the user would have seen, or how
much money would have gone wrong, if it were missing. A miss you cannot tie to a failure is not a
miss yet. Find the failure first.

## 6. Twists

**Twist 1: now 100×.** Five hundred million movements a day, about 30,000 a second at peak.

<details>
<summary>Answer</summary>

Re-run the estimate. About 30,000 short write transactions a second is past one primary, and
storage is past 200 TB a year. Split the ledger by account across several databases, keeping each
account's entries and cached balance on one. Most movements are between two accounts; place a user's
accounts together so their holds stay local. A transfer across two databases is no longer one
transaction: debit on one side, credit on the other, with an idempotent step and a compensating entry
if the second side fails, and a clearing account between the two that must return to zero. Hot
merchants are split into sub-accounts before anything else, because at this rate one row is the
first thing to break. The webhook receiver and the reconciliation job scale out easily: both are keyed
work on a queue.

</details>

**Twist 2: a region fails.**

<details>
<summary>Answer</summary>

Money prefers being unavailable to being wrong. The primary replicates synchronously to a standby,
so a committed movement survives the loss of one machine or zone. If the whole region goes, fail over
to a standby in another region only when you know what it has: an asynchronous standby can lose the
last few seconds of commits, and a lost commit is a payment the user saw and the ledger forgot. Two
writable copies of one balance are never allowed. After failover, payments left `pending` are
settled by the recovery job asking the provider, and the next reconciliation run catches anything
else. Wallet-to-merchant payments stop until a primary is back; top-ups queue or are refused with a
clear message.

</details>

**Twist 3: the product changes. Wallets now hold several currencies, and users can convert between
them.**

<details>
<summary>Answer</summary>

One account per currency per user; an entry's currency must equal its account's. Each journal
transaction sums to zero **per currency**, never across currencies. A conversion is two balanced
halves through an exchange account in each currency: user's account A −1,000, exchange account A
+1,000; exchange account B −(converted amount), user's account B +(converted amount). The rate and
its timestamp are stored on the journal transaction; the converted amount is rounded once, by a
stated rule, and the remainder is booked to a rounding account rather than dropped. Each currency's
minor unit differs (some have two decimal places, some none), so an amount is never read without its
currency code. Reconciliation now also covers the exchange accounts, whose balances are the
platform's open position in each currency.

</details>

## 7. Build a slice

No slice for this capstone.

## 8. Rubric

Score your cold attempt out of 100. Mastered at 80 or more on two cold attempts, the second at
least seven days after the first.

| Area | Points | Full marks when the attempt… |
|------|--------|------------------------------|
| Requirements | 10 | names the money targets (nothing created or lost, no double charge, consistent balances, auditable) and puts availability second, with a reason |
| Estimation | 10 | turns daily movements into a peak rate and storage, and says what the numbers settle: one database to start, and the hot row |
| API | 10 | keys every call that moves money, sends integers in minor units with a currency code, answers top-ups as pending, and rejects a reused key with a different body |
| Data model | 15 | has accounts, journal transactions and immutable entries summing to zero, derived balances with a same-transaction cache, and database checks for one-row rules |
| High-level design | 10 | separates the payment (talking to the provider) from the ledger (what moved), with a webhook path through a queue and no database transaction held across a provider call |
| Deep dive | 15 | goes deep on at least one of: the unknown outcome, webhooks with amount checks through a state machine, or concurrent debits with holds, naming the rejected approaches |
| Failure modes | 10 | covers a provider timeout, a duplicate or out-of-order webhook, a lost webhook found by reconciliation, and a wrong balance corrected by a new entry |
| Trade-offs | 10 | names the cost of each choice: the cached balance versus summing, lock versus conditional update, hot-row splitting versus an exact merchant balance, refusing versus guessing |
| Communication | 10 | drives the steps in order, says each decision before drawing it, and checks in with the interviewer when pushed |

## Further reading

- Stripe, *Idempotent requests* (API reference, checked 2026-12-07) —
  <https://docs.stripe.com/api/idempotent_requests>
- Stripe, *Advanced error handling*: network errors, indeterminate results and when to retry
  (checked 2026-12-07) — <https://docs.stripe.com/error-low-level>
- Stripe, *Receive Stripe events in your webhook endpoint*: duplicates, ordering, retries, signatures
  (checked 2026-12-07) — <https://docs.stripe.com/webhooks>
- Brandur Leach, *Designing robust and predictable APIs with idempotency*, Stripe blog (2017) —
  <https://stripe.com/blog/idempotency>
- Ilya Ganelin, *Ledger: Stripe's system for tracking and validating money movement* (2024) —
  <https://stripe.dev/blog/ledger-stripe-system-for-tracking-and-validating-money-movement>
- Stripe, *Payout reconciliation report* (checked 2026-12-07) —
  <https://docs.stripe.com/reports/payout-reconciliation>
- Nimish Sheth, Manas Kelshikar and Dhirendra Kumar Singh, *Zero-Sum by Design: 10 Years of Uber's
  Payments Platform*, Uber engineering blog (2026) — <https://www.uber.com/blog/ubers-payments-platform/>
- Martin Fowler, accounting patterns: *Account* — <https://martinfowler.com/eaaDev/Account.html>;
  *Reversal Adjustment* — <https://martinfowler.com/eaaDev/ReversalAdjustment.html>; *Accounting
  Entry* — <https://martinfowler.com/eaaDev/AccountingEntry.html>
- PostgreSQL manual, *Transaction Isolation* (checked 2026-12-07) —
  <https://www.postgresql.org/docs/current/transaction-iso.html>
