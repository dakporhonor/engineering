---
id: "C3"
title: Notification service
part: 5
level: beginner
prerequisites: ["2.6"]
objectives:
  - Turn "send notifications" into requirements with numbers, and size the peak from a campaign rather than the daily average
  - Design a fan-out that delivers a campaign to millions without delaying a one-time passcode
  - Put each channel behind one adapter interface that turns every provider response into done, retry later or give up
  - Make at-least-once delivery safe with an idempotency key, and say where a rare duplicate still remains
  - Use a transactional outbox so a committed change always produces its notification
  - Apply preferences, quiet hours and per-user limits, and track every delivery to a final status
status: draft
last_verified: 2026-12-07
---

## 1. Prompt

The interviewer reads it out and waits:

> Design a notification service for a large shopping app. Other teams' services call it when
> something happens to a user: an order ships, a password is reset, a payment fails. Marketing also
> uses it to send campaigns to millions of users at once. It must send email, SMS and push
> notifications, and nothing it accepts may be lost.

Forty-five minutes. Do the cold attempt first, alone, on a whiteboard or in Excalidraw, before you
open anything below.

## 2. Spot the pattern

<details>
<summary>Signals and the principle</summary>

Three phrases in the prompt carry the design.

- **"Campaigns to millions of users at once"** → fan-out. One request becomes millions of sends,
  far more than any server finishes in one go. That is queue-based load levelling from lesson 2.5:
  accept the work quickly, put it in a line, and let workers take it at the rate the outside world
  allows.
- **"Email, SMS and push"** → one interface, several adapters. Every channel has its own provider,
  its own limits, its own errors and its own speed. A slow SMS provider must not hold up push. So
  each channel gets its own line of work and its own workers.
- **"Nothing it accepts may be lost"** → at-least-once delivery, made safe. Retries are how you
  stop losing things, and retries are also how you send things twice. Lesson 2.6's idempotency key
  is what lets you keep the first without paying for the second. And "accepts" starts earlier than
  you think: in the service that called you.

**The principle:** accept fast, record durably, deliver at least once, and make the repeat
harmless.

</details>

## 3. Guided pass

Answer each checkpoint aloud, or on paper, before you open its hint.

**① Requirements.** An order-shipped email and a one-time passcode both go through this service.
What must be true for the passcode that need not be true for the email? Write two non-functional
requirements with numbers.

<details>
<summary>Hint</summary>

Ask how long the user waits. A passcode is useless after a minute or two, so it needs a tight
delivery target and an expiry: a passcode that arrives late should not arrive at all. A shipped
email can wait minutes. Then ask what "lost" means here: every accepted notification ends in a
final state you can show, never just missing.

</details>

**② Estimates.** 50 million people use the app each day. Which number sizes the senders: the daily
total, or something else?

<details>
<summary>Hint</summary>

Work out the everyday rate, then the campaign. A campaign to 40 million people "within the hour" is
a burst the daily average hides. Compare that burst with a limit you do not own: the push
provider's quota.

</details>

**③ API.** A calling service times out on its request to you and retries. What stops the user
getting the same email twice?

<details>
<summary>Hint</summary>

The caller sends an idempotency key with each request, built from its own event: the order id and
what happened to it. The second request with the same key returns the first one's result and
creates nothing.

</details>

**④ Data.** One "order shipped" event goes to a user with two phones and an email address. How many
rows do you store, and which one carries the status?

<details>
<summary>Hint</summary>

Separate what was asked for from what was sent. One notification row for the event, one delivery
row per channel and address. Status lives on the delivery, because the email can bounce while the
push arrives.

</details>

**⑤ High-level design.** Draw five to seven boxes from "order service commits a change" to "phone
buzzes". Where are the queues, and why there?

<details>
<summary>Hint</summary>

One queue to absorb what callers send, so intake stays fast. Then a step that decides who gets
what on which channel. Then one queue per channel, so each channel's workers move at their own
provider's speed.

</details>

**⑥ Deep dive.** A campaign of 40 million is going out. A user asks for a passcode. What makes sure
the passcode does not wait behind the campaign?

<details>
<summary>Hint</summary>

Separate lanes. Transactional and bulk work never share a queue, and the transactional lane gets
first claim on the provider's quota.

</details>

**⑦ Failure modes.** The SMS provider starts returning errors for every request. Walk through what
happens to a passcode, a shipped message and a campaign SMS.

<details>
<summary>Hint</summary>

Retries with growing, randomised waits. A dead-letter queue for what keeps failing. For the
passcode, a second provider or a second channel, because it expires before the first provider
recovers. The campaign SMS can simply wait.

</details>

## 4. Reference design

Open this only after the guided pass.

<details>
<summary>The reference design</summary>

### Requirements

**Functional.**

1. A service sends a notification to one user: a type (such as "order shipped") and the data it
   needs. The notification service decides which channels to use.
2. Marketing sends a campaign to an audience of millions, now or at a set time.
3. Channels: push to iPhone and Android, email, SMS, and a chat app. More will come.
4. Users choose which kinds of notification they get on which channel, and set quiet hours.
5. Anyone allowed can ask what happened to a notification, channel by channel.

**Out of scope,** said aloud: building audiences (marketing hands us a list), an in-app inbox, A/B
tests of the wording, and click analytics.

**Non-functional,** with numbers:

- **Nothing accepted is lost.** Every delivery ends in a final state: delivered, failed,
  suppressed (the user said no), or expired. Never just missing.
- **Fast for what is urgent.** 99% of passcodes and security alerts handed to the provider within
  5 seconds. A passcode not handed over within 2 minutes expires instead of arriving late.
- **Bulk is slower and that is fine.** A campaign reaches everyone within one hour.
- **Isolation.** No campaign, however big, delays a transactional notification.
- **No duplicates in normal running.** A rare duplicate after a crash is tolerated, and the design
  says exactly where it can happen.
- **The intake API** is available 99.95% of the time, about 4.4 hours of downtime a year.
- **Good citizen.** Stay inside every provider's limits and rules, or the provider slows us down
  or stops us.

Why ask about the passcode? Because it splits the system in two. Transactional notifications are
few, urgent and expected. Bulk ones are many, patient and easy to resent. Almost every later
decision follows from keeping them apart.

### Estimates

Using lesson 0.3's method: count times size, divided by time, then compare with one limit.

**Everyday traffic.** Assume 50,000,000 daily users and two transactional notifications each a day:
100,000,000 a day. Divide by 100,000 seconds: 1,000 a second on average. Shopping peaks in the
evening, so say three times that: 3,000 a second. Each notification goes out on about 1.5 channels
on average, so about 4,500 sends a second at peak. Far below what a handful of workers can do. Not
the problem.

**A campaign.** 40,000,000 users within one hour: 40,000,000 ÷ 3,600 is about 11,000 sends a
second. Already four times the everyday peak, and it arrives as a single request.

**The limit you do not own.** Firebase Cloud Messaging's default quota is 600,000 messages a minute
per project (checked 2026-12-07; Firebase says it changes). Say 30,000,000 of the campaign's users
get it as a push: spread over the hour, that is 500,000 a minute. Within ten times of the limit, so
the assumptions matter. If passcodes go out through the same project at the same time, a big
campaign can push them over the quota. The estimate just told you to keep the lanes apart, and to
pace the campaign below the quota on purpose.

**Storage.** About 200,000,000 deliveries a day (150 million everyday, plus a campaign). At 500
bytes each, that is 100 GB a day. Add about three status events per delivery at 100 bytes: 60 GB
more. Keep 30 days to answer "what happened?": about 5 TB. Within ten times of what one large
database holds comfortably, and growing. So partition delivery tables by day, drop old days in one
step, and archive them to object storage (lesson 1.9).

**Provider callbacks.** Email and SMS providers call back with status changes, roughly one or two
per send. Callbacks arrive at about the send rate, so the endpoint that receives them is sized like
intake.

The number that sizes the design is the campaign burst against the push quota, not the daily
total.

### Core entities

- **Notification** — what a caller asked for: type, user (or campaign), data, priority, and the
  caller's idempotency key.
- **Delivery** — one send on one channel to one address: a phone's push token, an email address, a
  phone number. It carries the status.
- **Delivery event** — each status change, in order, with the provider's code.
- **Template** — the wording for one notification type, on one channel, in one language, with a
  version.
- **Preference** — per user: which categories on which channels, quiet hours, time zone.
- **Device** — a user's push token and platform. One user may have several.
- **Campaign** — an audience, a template, a schedule and its progress.

### API

```http
POST /v1/notifications
Idempotency-Key: order-81723:shipped
{ "user_id": "u_42", "type": "order_shipped", "priority": "transactional",
  "data": { "order_id": "81723", "carrier": "..." } }
→ 202 Accepted { "notification_id": "n_9f2", "status": "accepted" }
```

`202 Accepted`, not `200 OK`: the service has recorded the request, not sent it. A repeat with
the same key returns the same `notification_id` and creates nothing. The caller does not choose
channels; it says what happened, and the service decides how to tell the user. That keeps
preferences in one place.

The other calls:

- `POST /v1/campaigns` — audience reference, template, send time, and a deadline. Returns the
  campaign id.
- `GET /v1/notifications/{id}` — status per delivery.
- `PUT /v1/users/{id}/preferences` — categories, channels, quiet hours, time zone.
- `POST /v1/users/{id}/devices` — register a push token when the app starts.
- `POST /v1/provider-events/{provider}` — where email and SMS providers report what happened. Not
  for our callers.

### High-level design

```mermaid
flowchart LR
  subgraph IN["Intake"]
    direction TB
    P["Calling<br/>services"] --> API["Intake API"]
    API --> IQ[["Intake<br/>queue"]]
  end
  subgraph PLAN["Decide"]
    direction TB
    PL["Planner<br/>preferences,<br/>template"] --> DB[("Notification<br/>database")]
  end
  subgraph SEND["Send, one lane<br/>per channel"]
    direction TB
    Q1[["Push queue"]] --> W1["Push workers"]
    Q2[["Email queue"]] --> W2["Email workers"]
    Q3[["SMS queue"]] --> W3["SMS workers"]
  end
  PR["Providers:<br/>APNs, FCM,<br/>email, SMS"]
  IN --> PLAN --> SEND --> PR
```

A request comes in and is put on the intake queue; the API answers `202` as soon as the queue has
it. The **planner** takes it off, looks up the user's preferences and devices, picks the channels,
renders the template for each, writes one delivery row per channel, and puts each delivery on its
channel's queue. **Channel workers** take deliveries off their queue and call the provider: Apple
Push Notification service (APNs) for iPhones, Firebase Cloud Messaging (FCM) for Android, an email
provider, an SMS provider.

Why split planning from sending? Because they fail differently. Planning reads our own data and is
fast. Sending waits on someone else's servers and their limits. Split, each side scales on its
own, and a slow provider never backs up intake.

### Data model

The delivery table is the heart of it. A sketch in PostgreSQL:

```sql
CREATE TABLE delivery (
  id              uuid PRIMARY KEY,
  notification_id uuid NOT NULL REFERENCES notification (id),
  user_id         bigint NOT NULL,
  channel         text NOT NULL,
  address         text NOT NULL,
  status          text NOT NULL,
  attempts        int  NOT NULL DEFAULT 0,
  send_after      timestamptz NOT NULL,
  expires_at      timestamptz,
  provider_ref    text,
  UNIQUE (notification_id, channel, address)
);
```

The `notification` table has a unique constraint on the caller's idempotency key, and the delivery
table has one on (notification, channel, address). Those two constraints are where "never twice"
is enforced: in the database, where a race cannot slip past them. `send_after` holds a delivery
back during quiet hours. `expires_at` kills a passcode that is already too late. Status events go
to their own table, append-only, so the history is never overwritten. Both tables are partitioned
by day.

Preferences, devices and templates are small and read on every planning step. They sit in the
same database with a cache in front (lesson 2.4).

### Deep dives

#### 1. Fan-out to millions

A campaign is one request that must become 40 million deliveries. Where does the expansion happen?

1. **Expand in the API request.** Loop through the audience and send each one. The request runs
   for hours, and a crash halfway leaves no record of where it stopped. Never.
2. **One queue for everything.** Expand into one big queue that all workers read. It works until
   the campaign's 40 million messages sit in front of a passcode, and until a slow SMS provider
   holds up workers that could have been sending push.
3. **Two-step fan-out, a lane per channel and priority** *(Preferred)*. A campaign worker splits
   the audience into chunks of, say, 1,000 users and puts one message per chunk on a bulk planning
   queue: 40,000 messages, not 40 million. Planners expand each chunk into deliveries and put them
   on per-channel queues, in two lanes: transactional and bulk. Workers read the transactional
   lane first. Queue calls are batched too; Amazon SQS, for example, sends up to 10 messages in
   one call. Each chunk is small enough to retry on its own, and progress is a count of finished
   chunks.
4. **Let the provider fan out.** FCM can send one message to a topic that millions of devices
   subscribe to. Firebase says topics are "optimized for throughput rather than latency" and suit
   public information like weather alerts. Cheap and fast for a message that is the same for
   everyone. But it cannot respect each user's preferences, language or quiet hours, and you get
   no per-user status. Use it for a public broadcast, not a personal campaign.

Approach 3 wins because it keeps the rule that matters most: the transactional lane never waits.
And it paces the bulk lane below the provider's quota on purpose, rather than letting the provider
refuse.

> **Say it in the room:** "A campaign is one request that becomes forty thousand chunks, then forty
> million deliveries, in their own lane, so a passcode never queues behind it."

#### 2. Channels as adapters

Every provider speaks its own language. APNs takes requests over HTTP/2 and answers `410` when a
token is no longer active. FCM answers `404` with "unregistered" for the same thing. An email
provider reports a hard bounce minutes later, by callback. How do workers deal with all of that?

1. **Branch in the worker.** One worker with `if channel == "sms"` everywhere. Each new channel
   edits code every other channel depends on, and a bug in the SMS branch can break push.
2. **One interface, one adapter per channel** *(Preferred)*. Every adapter takes a rendered
   delivery and returns one of four outcomes: **accepted** (with the provider's reference),
   **retry later** (with how long to wait), **bad address** (stop, and stop using it), or **give
   up** (the message itself is wrong). The worker only knows those four. Adding a chat app is a
   new adapter, not a new worker.
3. **Buy an aggregator.** One vendor that speaks every channel. Fast to start, one bill. The cost:
   their limits, their outage and their pricing become yours, and switching later is a migration.
   A fine choice for a small team; at this scale you would still want approach 2 in front of it, so
   the vendor is one adapter you can replace.

What goes inside each adapter is the provider's own rulebook, mapped onto the four outcomes:

| Provider says | Outcome |
|---|---|
| APNs `200`, FCM success | accepted |
| APNs `429` (too many requests for one device), FCM `429` quota exceeded, FCM `503` overloaded | retry later |
| APNs `410` unregistered, FCM `404` unregistered, an email hard bounce | bad address: delete the token, suppress the address |
| APNs payload too large | give up, and alert: the template is wrong |

Apple says not to retry "unregistered", "bad device token" or "payload too large", and that an
error code beginning with 4xx "slows down your ability to send notifications". Firebase says senders that cause problems
risk being denylisted. Amazon SES does not retry a hard bounce and strongly recommends you do not
either. Cleaning bad addresses is not tidiness. It keeps the provider willing to take your
traffic.

> **Say it in the room:** "Each channel is an adapter that turns its provider's answers into four
> outcomes. The workers never see a provider's error code."

#### 3. Retries, dead letters and provider failure

The SMS provider times out. What happens to the delivery?

1. **Retry in a loop inside the worker.** Simple, and it ties the worker up for the whole wait.
   Every worker ends up waiting on the same broken provider, and the queue behind them stops.
2. **Back to the queue with a delay, then a dead-letter queue** *(Preferred)*. The worker gives up
   the message and it comes back after a wait. In SQS, a message that is not deleted before its
   visibility timeout ends becomes visible again for another worker. Each wait is longer than the
   last, up to a cap, with randomness added. AWS's backoff article shows why: backoff alone leaves
   clients retrying in clumps; "the solution isn't to remove backoff. It's to add jitter." Some
   providers set the wait for you: FCM's quota error asks for at least one minute before the first
   retry, and its overload error says to honour the Retry-After header. After a set number of
   tries (SQS calls it the maxReceiveCount), the message moves to a **dead-letter queue**. Nothing
   is lost. Someone looks at it, fixes the cause, and moves it back.
3. **Fail over to another provider or another channel.** Two SMS providers behind the same adapter
   interface; when one fails repeatedly, a circuit breaker (lesson 2.12) sends traffic to the
   other. For a passcode, if push fails, fall back to SMS. It costs money, a second contract, and
   a second set of rules to follow, so do it only for what cannot wait: passcodes and security
   alerts.

Use 2 for everything and add 3 for the transactional lane. And check `expires_at` before every
retry: a passcode that is three minutes late is marked expired, not sent. A late passcode is worse
than none, because the user has already asked for another one.

> **Say it in the room:** "Retries go back on the queue with growing, jittered waits. What keeps
> failing lands in a dead-letter queue, and only passcodes pay for a second provider."

#### 4. At least once, but not twice

Count the places a notification can be repeated. The calling service retries after a timeout. A
standard SQS queue "might" deliver "more than one copy" of a message. A worker crashes after the
provider accepted the message but before it saved "accepted", so the queue hands the message to
another worker. Each of these is the system doing its job: making sure nothing is lost. So what
stops the user getting two?

1. **Trust the queue.** An SQS FIFO queue drops a repeated send within a 5-minute deduplication
   window. That covers the producer's retry into the queue. It does not cover a worker that sends
   and then crashes, and it does not cover a retry six minutes later.
2. **An idempotency key at every step, enforced by the database** *(Preferred)*. The caller's key
   makes the notification unique. The (notification, channel, address) pair makes each delivery
   unique. Before sending, a worker claims the delivery in one conditional update: set status to
   "sending" only where it is still "queued". If no row changes, someone else has it, and the
   worker drops the message. LinkedIn's notification platform does the same at its own scale: when
   its stream job restarts and reprocesses a request, it drops "any request it has already
   processed".
3. **Make the leftover duplicate harmless on screen.** One gap remains: the crash between "the
   provider accepted it" and "we wrote accepted". On retry, the worker cannot know whether the
   first send arrived. For push to iPhones, set APNs's `apns-collapse-id` to the delivery id. Apple
   describes it as merging multiple notifications "into a single notification for the user", so a
   repeat replaces the first rather than adding a second. FCM's `collapse_key` does a related job
   for messages stored while a phone is offline: only the latest is kept. Email and SMS have no
   such trick; the rare duplicate goes out.

Approach 2, with 3 on push. And say the honest version aloud: the database makes duplicates rare,
not impossible. If an interviewer pushes on "exactly once", lesson 2.6 is your answer: exactly once
between two systems that can crash is a myth; at-least-once plus idempotent handling is what you
build.

> **Say it in the room:** "Every hop is at-least-once. A unique key at each hop makes the repeat a
> no-op, and a collapse id hides the one duplicate I cannot rule out."

#### 5. Preferences, quiet hours and limits per user

LinkedIn's engineers wrote that repetitive, excessive notifications led members to complain and
switch notifications off, which is why they put every notification through one platform that
decides channel, timing and volume. The lesson is that sending is the easy half. Where should
those decisions live?

1. **Each calling service checks preferences itself.** Every team writes it again, each slightly
   differently, and nobody sees the total a user receives in a day.
2. **The planner decides, once, for everything** *(Preferred)*. Before creating deliveries, the
   planner applies, in order:
   - **Category and channel preferences.** The user turned off marketing email: no email delivery,
     status "suppressed", so the record still shows why.
   - **Must-send types.** Passcodes and security alerts ignore marketing opt-outs and quiet hours.
     A user who turns off promotions still needs their passcode.
   - **Quiet hours,** in the user's own time zone. A bulk delivery falling at 2 a.m. gets a
     `send_after` of 8 a.m. It is held back, not dropped.
   - **A cap per user per day** for bulk: say three marketing pushes. A counter per user per day
     does it; lesson 2.10 shows the general mechanism.
3. **Batch into a digest.** Instead of ten "someone liked your review" pushes, one summary.
   LinkedIn's platform holds certain notifications and sends "a group of notifications together as
   one notification at a later time". This is the third twist below.

Approach 2. The cost: the planner becomes the one place every notification passes through, so it
must be stateless and scaled out, with preferences cached. And for a delivery held back for hours,
check the opt-out again just before sending; the user may have turned it off at 3 a.m.

For email there are outside rules as well. Since 1 February 2024, Google requires senders of more
than 5,000 messages a day to Gmail accounts to support one-click unsubscribe on marketing and
subscribed messages, and it asks every sender to keep spam rates below 0.3%. A preference store that the unsubscribe
link writes to is not optional.

> **Say it in the room:** "Callers say what happened. The planner decides whether, when and where
> to tell the user, so preferences, quiet hours and caps live in one place."

#### 6. Templates and languages

Who writes the words the user reads, and in which language?

1. **Callers send finished text.** The order service writes "Your order has shipped". Every team
   formats differently, nobody can translate centrally, and a wording change needs a deploy of
   someone else's service.
2. **The service owns templates** *(Preferred)*. A template per type, channel and language, with a
   version. The planner renders it with the caller's data, using the user's language and falling
   back to a default when a translation is missing. Each delivery records the template version, so
   you can answer "what exactly did we send?" a month later. Each channel gets its own wording
   because each has its own limits: an APNs payload is at most 4 KB (checked 2026-12-07); SMS is
   short and charged per message; email can carry a full page.
3. **Let the phone translate.** FCM's localisation fields send a key instead of text; the phone
   "finds the corresponding string in the app's localized files". No rendering on our side, and
   the text matches the app. But a new message needs an app release, and it works for push only.

Approach 2 for all channels. Approach 3 is a fine choice for a few fixed push messages that ship
with the app.

> **Say it in the room:** "Callers send data, never text. Templates are versioned per channel and
> language, and each delivery records which version it used."

#### 7. Never lost when the change commits

Go back to where "accepted" starts. The order service marks the order shipped in its database,
then calls the notification service. What if it crashes between the two?

1. **Call after the commit.** The order is shipped and nobody is told. Lost.
2. **Call before the commit, or inside the transaction.** If the transaction then rolls back, the
   user is told about a shipment that never happened. And a slow notification call now holds a
   database transaction open.
3. **Transactional outbox** *(Preferred)*. In the same transaction that marks the order shipped,
   the order service inserts a row into an outbox table in its own database. Both commit or
   neither does. A separate relay reads new outbox rows and sends them to the notification
   service, then marks them sent. microservices.io describes two ways to build the relay: poll the
   table, or read the database's transaction log.

Why not one transaction across the database and the notification service? That is two-phase
commit, and as microservices.io puts it, "2PC is not an option": the queue or the database may not
support it, and it couples the two services' availability. The outbox has a cost too: the relay
"might publish a message more than once". That is fine, because the request carries the
idempotency key from deep dive 4. The outbox is the reason that key must exist.

The same problem sits inside our own service. The intake API answers `202` only after the intake
queue confirms it has the message, and the planner writes the delivery rows before it queues them.
Each step records first and moves second. Lesson 3.4 covers the outbox in full.

> **Say it in the room:** "The calling service writes the notification into its own outbox in the
> same transaction as the change. A relay sends it on, perhaps twice, and our idempotency key makes
> twice harmless."

#### 8. Tracking delivery status

What does "sent" mean? Less than it sounds.

- APNs answers `200` when it accepts the request. If the phone is off, Apple stores the
  notification and keeps trying until the `apns-expiration` time you set, for up to 30 days, but it
  keeps only one notification per app; most of the time the latest. Set expiration to 0 and it
  tries once and stores nothing.
- FCM separates a message being accepted by its servers from being delivered to the app on the
  device.
- Twilio, as an example SMS provider, moves a message through queued, sending, sent, and then
  delivered or undelivered. The last two come from the phone carrier's delivery receipt, later, by
  callback.
- An email provider reports bounces and complaints by callback, sometimes minutes after accepting
  the message.

So how do you keep an honest status?

1. **Poll each provider for each message.** Millions of calls a day to ask "anything new?", most
   answered "no". Slow and expensive.
2. **Record what you know when you send, take the rest from callbacks** *(Preferred)*. The worker
   records "accepted" and the provider's reference. Provider callbacks land on the provider-events
   endpoint, which only checks the request is genuinely from the provider, puts it on a queue, and
   answers at once. A tracker matches each event to its delivery by the provider's reference and
   appends a delivery event. Callbacks can come twice and out of order, so status only moves
   forward: "delivered" never goes back to "sent". A hard bounce also marks the address
   suppressed, so the planner stops choosing it.
3. **Ask the app.** For push, the app can report "displayed" or "opened" back to us. The truest
   signal for push, but only when the app runs, and it is product analytics as much as delivery.

Approach 2, plus 3 if the product wants open rates. Then watch three numbers: time from accepted to
handed to the provider, per lane; the share of deliveries ending failed, per provider; and the size
of each dead-letter queue.

> **Say it in the room:** "Sent means the provider accepted it. Delivered arrives later by
> callback, and status only moves forward."

### Final architecture

```mermaid
flowchart LR
  subgraph SRC["Callers"]
    direction TB
    OS["Order service<br/>+ outbox"] --> RL["Outbox relay"]
    CT["Campaign<br/>tool"]
  end
  subgraph IN["Intake and plan"]
    direction TB
    API["Intake API<br/>idempotency key"] --> IQ[["Intake queue"]]
    CW["Campaign<br/>chunker"] --> BQ[["Bulk planning<br/>queue"]]
    IQ --> PL["Planner<br/>prefs, quiet hours,<br/>caps, templates"]
    BQ --> PL
  end
  subgraph LANES["Lanes per channel"]
    direction TB
    TQ[["Transactional<br/>push / email / SMS"]] --> W["Channel workers<br/>adapters"]
    BL[["Bulk<br/>push / email / SMS"]] --> W
    W -.->|"keeps failing"| DLQ[["Dead-letter<br/>queues"]]
  end
  subgraph OUT["Providers and status"]
    direction TB
    PR["APNs, FCM,<br/>email, SMS,<br/>chat app"] -->|"callbacks"| TR["Status<br/>tracker"]
    TR --> DB[("Notifications,<br/>deliveries,<br/>events")]
  end
  RL --> API
  CT --> CW
  PL --> LANES
  W --> PR
```

Read it left to right. The order service's change and its notification commit together; the relay
carries the notification to intake. Campaigns are chunked before planning. The planner applies
preferences, quiet hours, caps and templates and writes the deliveries. Transactional and bulk
lanes are separate, per channel. Workers send through adapters; what keeps failing goes to a
dead-letter queue. Providers report back, and the tracker moves each delivery forward to its final
status.

### What each level shows

| Level | The answer shows |
|-------|------------------|
| Mid | Queue between intake and sending, one worker pool per channel, retries with backoff, and a dead-letter queue. Knows "sent" is not "delivered". |
| Senior | Sizes the campaign against the push quota and separates transactional from bulk lanes because of it. Idempotency key at each hop, enforced by unique constraints. Names the duplicate that remains after a crash and how collapse ids hide it on push. Adds the outbox at the source. |
| Staff | Treats notifications as a platform other teams build on: callers send events, one planner owns preferences, caps and quiet hours across every team, templates are versioned, providers are replaceable adapters. Plans quota requests before launches, sets per-lane service level objectives, and treats the provider's goodwill and the user's patience as limits to design for. |

</details>

## 5. Diff

Put your cold attempt next to the reference design. Write down three things the reference has that
your attempt missed, and for each one, why it matters: which requirement fails without it, and
what the user would see.

If you find fewer than three, look first at these: separate lanes for transactional and bulk work,
the outbox in the calling service, and where your design still sends a duplicate.

## 6. Twists

**Twist 1 — now 100×.** The app grows a hundredfold: 10 billion transactional notifications a day.
What breaks first, and what do you change?

<details>
<summary>Answer</summary>

Re-run the numbers. 10,000,000,000 ÷ 100,000 = 100,000 a second on average, about 300,000 at peak,
and with 1.5 channels each, about 450,000 sends a second. Push alone might be 200,000 a second,
which is 12 million a minute, twenty times FCM's default quota of 600,000 a minute (checked
2026-12-07). Far above it. The first limit crossed is one you do not own. Firebase lets you request
more quota and says no increase is guaranteed, so request early, before the growth, not during
it.

What you change, in order:

1. **Ask whether 100× notifications is what users want.** At 40 a user a day, people switch them
   off. LinkedIn built its platform to send fewer, better-timed ones. Digests and per-user caps cut
   the count before any machine is added.
2. **The database.** 15 billion deliveries a day at 500 bytes is about 7.5 TB a day, far past one
   machine. Split
   delivery tables by user id across many databases (lesson 3.3) and keep fewer days hot.
3. **The queues and workers** scale out; they are stateless. Planners too, with preferences
   cached.

Everything else stays. Name the first limit with a number, change only that part.

</details>

**Twist 2 — a region fails.** The region running the notification service goes down for an hour.
What is lost, what is late, and what is sent twice?

<details>
<summary>Answer</summary>

**Lost:** nothing that was accepted, if each step recorded before it moved on. Calling services
still commit to their outboxes; their relays retry until intake answers again. Messages already
on the failed region's queues wait there, or are replayed from the database's delivery rows still
marked "queued" once a second region takes over.

**Late:** everything for an hour. Bulk is fine with that. Transactional is not, and passcodes
expire on purpose: `expires_at` stops a backlog of hour-old passcodes going out when the region
returns. Users ask for a new one.

**Sent twice:** deliveries that were in flight when the region died. Workers had sent some of
them but not recorded it. A second region replaying "queued" and "sending" rows will send those
again. iPhone push repeats collapse on screen; email and SMS repeats go out. That is the honest cost of
at-least-once, and it is why you state it in the requirements.

**What changes:** run the intake API and workers in two regions, with the notification database
replicated across them; lesson 3.8 covers what that costs.

</details>

**Twist 3 — the product changes.** Marketing wants a daily digest: instead of a push for every
review like, one email each morning listing them.

<details>
<summary>Answer</summary>

The planner gains one more decision. For digest-eligible types, it does not create a delivery. It
adds the notification to the user's digest for the next morning, in the user's own time zone,
with status "held for digest". This is what LinkedIn's platform calls aggregation: holding
notifications and sending "a group of notifications together as one notification at a later
time".

A scheduler runs each hour, finds users whose local morning has arrived, and creates one
notification of type "daily digest" per user, rendered from a digest template with the held
items. That notification flows through the normal path: preferences, lanes, adapters, status.
The held notifications get a final status, "digested", pointing at the digest. Nothing ends
missing.

Two details to name: the digest's idempotency key is the user and the date, so a scheduler that
runs twice sends one digest; and a user who opened the app and saw the likes already can have them
dropped from the digest, the way LinkedIn filters notifications a member has already acted on.

</details>

## 7. Rubric

Score your cold attempt, then your redo seven days later. Mastered at 80 or more out of 100 on two
cold attempts.

- **Requirements — 12.** Functional list with what is out of scope said aloud (3). Splits
  transactional from bulk (3). Non-functional targets with numbers, including a delivery target
  and an expiry for passcodes (3). States "never lost" as "every delivery ends in a final state"
  (3).
- **Estimation — 8.** Everyday rate and peak from stated assumptions (3). Campaign burst sized
  separately (2). Compared with the push provider's quota, and the decision it settles named (3).
- **API — 10.** Accepts with `202`, not `200` (2). Idempotency key from the caller's event (4).
  Callers send type and data, not channels or text (2). Preferences, devices and status calls
  (2).
- **Data model — 10.** Notification separate from delivery (4). Status on the delivery, with an
  append-only event history (3). Unique constraints that enforce no duplicates (3).
- **High-level design — 12.** Queue between intake and planning (3). Planner separate from senders
  (3). A queue and workers per channel (3). Providers and their callbacks drawn (3).
- **Deep dive — 18.** Fan-out by chunks with separate transactional and bulk lanes (5). Channels
  as adapters with outcomes mapped from provider codes (4). Retries with backoff and jitter, and a
  dead-letter queue (4). Transactional outbox at the source (5).
- **Failure modes — 12.** Provider outage: retries, dead-letter queue, fallback for passcodes
  (4). Worker crash mid-send: names the duplicate that remains and how push collapses it (4). Bad
  tokens and hard bounces cleaned up to protect the sender's standing (4).
- **Trade-offs — 10.** Two or more approaches per deep dive, one chosen with its cost (4).
  Provider fan-out (topics) against own fan-out (3). Fallback provider or channel cost against the
  urgency it buys (3).
- **Communication — 8.** Drives the order of steps and says what is skipped (3). Answers a
  redirect at once (2). Closes with a summary that names each decision and its cost (3).

## Further reading

- Apple, *Sending notification requests to APNs* —
  https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns
- Apple, *Handling notification responses from APNs* —
  https://developer.apple.com/documentation/usernotifications/handling-notification-responses-from-apns
- Firebase, *Throttling and quotas* — https://firebase.google.com/docs/cloud-messaging/throttling-and-quotas
- Firebase, *FCM error codes* — https://firebase.google.com/docs/reference/fcm/rest/v1/ErrorCode
- Firebase, *Topic messaging* — https://firebase.google.com/docs/cloud-messaging/topic-messaging
- Firebase, *Collapsible message types* —
  https://firebase.google.com/docs/cloud-messaging/customize-messages/collapsible-message-types
- Firebase, *Understanding message delivery* — https://firebase.google.com/docs/cloud-messaging/understand-delivery
- Firebase, *Localize messages* —
  https://firebase.google.com/docs/cloud-messaging/customize-messages/localize-messages
- AWS, *Amazon SQS dead-letter queues* —
  https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html
- AWS, *Amazon SQS visibility timeout* —
  https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html
- AWS, *Amazon SQS standard queues* —
  https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues.html
- AWS, *Exactly-once processing in Amazon SQS* —
  https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues-exactly-once-processing.html
- Marc Brooker, *Exponential Backoff And Jitter*, AWS Architecture Blog —
  https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/
- Chris Richardson, *Pattern: Transactional outbox* — https://microservices.io/patterns/data/transactional-outbox.html
- Changji Shi and Adriel Fuad, *Air Traffic Controller: Member-First Notifications at LinkedIn*,
  LinkedIn Engineering, 2018 —
  https://engineering.linkedin.com/blog/2018/03/air-traffic-controller--member-first-notifications-at-linkedin
- Twilio, *Track the message status of outbound messages* —
  https://www.twilio.com/docs/messaging/guides/track-outbound-message-status
- AWS, *Amazon SES deliverability concepts* —
  https://docs.aws.amazon.com/ses/latest/dg/send-email-concepts-deliverability.html
- Google, *Email sender guidelines* — https://support.google.com/a/answer/81126
