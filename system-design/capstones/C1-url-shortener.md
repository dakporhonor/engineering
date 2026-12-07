---
id: "C1"
title: URL shortener
part: 5
level: beginner
prerequisites: ["1.10"]
objectives:
  - Turn the URL shortener prompt into requirements and estimates that fix the code length, the redirect rate and the cache size
  - Compare four ways to generate short codes and choose one for stated requirements, naming its cost
  - Choose between a permanent and a temporary redirect, and say what each does to caching and click counts
  - Design a read path with a cache and a CDN that also handles expiry and unknown codes
  - Add custom aliases, expiry and abuse controls without breaking the uniqueness of codes
  - Build short-code generation and the redirect on one box, with tests that prove them
status: draft
last_verified: 2026-12-07
---

## 1. Prompt

> Design a URL shortener. A user pastes a long link and gets a short one back. Anyone who opens the
> short link lands on the long one.

Set a timer for 45 minutes. Answer it alone, on paper or a whiteboard, before you open anything
below. Use the seven steps from lesson 0.2: requirements, estimates, API, data, high-level design,
deep dive, failure modes.

## 2. Spot the pattern

Before you read on: which words in the prompt tell you what this system is really about?

<details>
<summary>Signals and principle</summary>

**Signals.**

- "short link" — every link needs a **short code**, unique forever, and short enough to type or
  print. That is an ID generation problem with a length budget.
- "anyone who opens" — opening a link is a **redirect**: the server answers with a status code and a
  `Location` header, and the browser goes there.
- Each link is written once and opened many times — **reads far exceed writes**.

**Principle.** Two problems carry the whole design: **ID generation** (make a unique, short code
without every server waiting on every other) and **read-heavy caching** (make the redirect cheap,
because it is nearly all of the traffic). Everything else — analytics, expiry, custom names, abuse —
is a deep dive that leans on one of those two.

</details>

## 3. Guided pass

Answer each checkpoint before you open its hint. Write your answer down; the gap between your note
and the hint is what you study.

### Requirements

What must the system do, and how well? Name the read:write ratio, and say how fresh a redirect must
be after a link is created or disabled.

<details>
<summary>Hint</summary>

Create a short link, follow it, and — if you choose — custom names, expiry and click counts. Leave
out accounts, link editing and a dashboard unless the interviewer wants them. The targets that
matter: the redirect is fast and almost always up; a new link works at once for its creator; a
disabled link stops working within minutes, not days.

</details>

### Estimates

How many links a day, how many redirects a second at peak, and how many characters does a code
need to last ten years?

<details>
<summary>Hint</summary>

State an assumption for new links a month and a read:write ratio, then turn them into requests per
second. Multiply by years to get the total number of links. Then find the smallest code length whose
number of possible codes is well above that total: each character has 62 choices (a–z, A–Z, 0–9).

</details>

### API

Which calls do clients make? What does the redirect call return — a page, or something else?

<details>
<summary>Hint</summary>

Two calls carry it: one to create a link (long URL in, short URL out) and one to follow it
(`GET /{code}`, which answers with a redirect status and a `Location` header, not a page). Decide
what a retried create returns.

</details>

### Data

What is stored per link, what is the hot read, and which field must be unique?

<details>
<summary>Hint</summary>

One table: the code, the long URL, who made it, when, when it expires, and whether it is disabled.
The hot read is "the long URL for this code" — one row, by its key. The code is the primary key, so
the database itself refuses a duplicate.

</details>

### High-level design

Draw five to seven boxes. Do the redirect path and the create path share every box?

<details>
<summary>Hint</summary>

They should not. The redirect path is huge, read-only and must stay up; the create path is small and
writes. Split them, so a slow create can never slow a redirect, and put a cache in front of the
redirect path's database reads.

</details>

### Deep dive

How does a server make a code that no other server will make, without asking a shared counter on
every create?

<details>
<summary>Hint</summary>

Think about what you must coordinate and how often. A single counter coordinates on every create. A
random code never coordinates but can collide. Is there something in between, where a server
coordinates once and then works alone for a while?

</details>

### Failure modes

The cache goes down at peak. The thing that hands out codes goes down. Someone shortens a phishing
page. What does the user see in each case?

<details>
<summary>Hint</summary>

For each one, say what fails, what a person clicking a link sees, and what limits the damage. A
redirect that keeps working while creates fail is a much better outage than the reverse.

</details>

## 4. Reference design

Open this only after the guided pass.

<details>
<summary>Reference design</summary>

### Requirements

**Functional.**

1. Create: given a long URL, return a short URL with a unique code.
2. Redirect: opening the short URL sends the browser to the long URL.
3. Optional custom alias: the user picks the code, such as `/spring-sale`.
4. Optional expiry: a link can stop working at a set time.
5. Click counts per link, available within minutes, not seconds.

Out of scope unless asked: accounts and sign-in, editing where a link points, a live dashboard.

**Non-functional** (this course's targets for the exercise, not industry figures).

- The redirect answers in under 100 ms at the server for 99% of requests.
- The redirect is up 99.99% of the time, about 52.6 minutes down a year. Creating links is up 99.9%,
  about 8.76 hours. A broken redirect breaks every link ever printed; a broken create only delays
  new ones.
- A new link works for its creator at once: read-your-writes.
- A disabled or expired link stops working everywhere within five minutes.
- Codes are never reused. A printed link must not one day point somewhere else.

**Estimates** (assumptions stated first, then the arithmetic from lesson 0.3).

| Quantity | Working | Result |
|----------|---------|--------|
| New links | assume 100 million a month | about 3.3 million a day, about 40 writes a second |
| Redirects | assume 100 reads per write | about 4,000 a second on average |
| Peak redirects | assume 10× average when a link goes viral | about 40,000 a second |
| Links over 10 years | 100 million × 12 × 10 | 12 billion |
| Code length | 62⁶ ≈ 56.8 billion; 62⁷ ≈ 3.5 trillion | 7 characters, room to spare |
| Storage | 12 billion rows × 500 bytes | about 6 TB over ten years |
| Hot set | assume 10 million links get most clicks × 500 bytes | about 5 GB — one cache machine holds it |

Which number decides the design? The read:write ratio. Writes are 40 a second; one database handles
that without effort. Redirects are a hundred times more, so the read path is where the boxes go.

### Core entities

- **Link** — a code, the long URL it points to, its owner, its creation time, an optional expiry and
  a disabled flag.
- **Click** — one redirect served: the code, the time and coarse details such as country and
  referrer. Written in huge numbers, read only in totals.
- **Code range** — a block of counter values handed to one server (only in the preferred approach
  below).

### API

```http
POST /links
Content-Type: application/json

{ "url": "https://example.com/some/very/long/path?with=params",
  "alias": "spring-sale",
  "expiresAt": "2027-03-31T23:59:59Z" }

201 Created
{ "code": "spring-sale", "shortUrl": "https://sho.example/spring-sale",
  "url": "https://example.com/some/very/long/path?with=params",
  "expiresAt": "2027-03-31T23:59:59Z" }
```

```http
GET /aZ3k9Qx

302 Found
Location: https://example.com/some/very/long/path?with=params
Cache-Control: private, max-age=300
```

`alias` and `expiresAt` are optional. Three more answers on the redirect: `404 Not Found` for a code that never existed, `410 Gone` for
one that expired or was disabled, and `409 Conflict` on create when the alias is taken.

Why does `POST /links` return the whole link? So the creator sees it work at once, from the same
response, without reading a copy that may lag behind. What if the client retries a create after a
timeout? Without an alias, the retry makes a second short link to the same place. That is harmless:
it costs one code. If the product cares, the client sends an idempotency key (lesson 2.6).

### High-level design

```mermaid
flowchart LR
  U[Browser] --> R["Redirect service<br/>GET /code"]
  R --> C[("Cache<br/>code → URL")]
  R -->|miss| DB[("Links<br/>database")]
  A[App or API user] --> W["Create service<br/>POST /links"]
  W --> DB
```

Two services, one database. The **redirect service** reads; on a cache miss it reads the database
and fills the cache — cache-aside. The **create service** writes a row and returns the code. They
scale apart: the redirect service needs many copies, the create service needs two for safety.

### Data model

```sql
CREATE TABLE links (
  code        text PRIMARY KEY,           -- generated or chosen; unique by construction
  long_url    text NOT NULL,
  owner_id    bigint,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz,
  disabled_at timestamptz
);
```

The hot read is `SELECT long_url, expires_at, disabled_at FROM links WHERE code = $1` — one row by
its primary key. Clicks do not go in this table. A redirect that updates a counter row turns every
read into a write, and a viral link turns one row into the hottest lock in the database. Clicks go
to a log and are counted later (deep dive 2).

### Deep dive 1 — generating unique short codes

Follow one create. A request arrives at one of the create servers. That server needs a code that no
other server has handed out, ever, and it must be at most 7 characters. What are the ways to get
one?

First, the idea all four share. **Base62** writes a number using 62 symbols, a–z, A–Z and 0–9,
the way decimal uses 10. The number 125 is "21" in base62, because 2 × 62 + 1 = 125. Seven base62
characters cover every number below 62⁷, about 3.5 trillion. So the question becomes: how does each
server get a number nobody else has?

**Approach 1 — one counter, then base62.** Every create asks the database for the next value of a
single sequence, and the server writes it in base62. Codes are as short as they can be, and unique
because one place counts. Flickr ran its sharded MySQL fleet on exactly this kind of "ticket
server", with two of them — one handing out odd numbers, one even — so losing one did not stop
creates. Its own engineers called it "not particularly elegant", and said it worked very well for
them. The costs: every create waits on that counter, and the codes come out in order, so anyone can
guess the next one and count how many links you make.

> **Say it in the room:** "A single counter gives the shortest codes, but every create waits on one
> place, and the codes are guessable."

**Reach for it when** writes are tens a second and codes need not look random. **Not when** creates
must keep working while the counter is down, or when guessable codes leak something.

**Approach 2 — hash the long URL, handle collisions.** Hash the long URL and keep the first 7
base62 characters. No coordination at all. But 7 characters throw away most of the hash, so two
different URLs will sometimes share a code. With 12 billion codes stored, a new random code clashes
with an existing one about one time in 300. So the insert must check: insert only if the code is
free, and on a clash add a salt to the URL, hash again and retry. The primary key makes that check
safe under concurrency — the database refuses the duplicate. Hashing also gives the same code for
the same URL, which sounds useful until two users shorten the same page and want separate click
counts.

> **Say it in the room:** "Hashing needs no coordination, but at 7 characters collisions are real,
> so every insert is insert-if-absent with a retry."

**Reach for it when** the same long URL should always get the same code. **Not when** you want
creates to succeed in one write every time as the table fills up.

**Approach 3 — pre-allocated counter ranges.** Keep the counter, but take it in blocks. When a
create server starts, it asks a small allocator for a range — say values 5,000,000 to 5,000,999 —
and records that the range is taken. It then hands out those thousand codes from memory, with no
call to anyone. When the range runs out, it asks for the next. A server that crashes loses the rest
of its range; that wastes a few hundred codes out of 3.5 trillion, which does not matter. Before
writing a number in base62, the server scrambles it with a reversible, keyed shuffle over the 7-
character space, so consecutive numbers do not give consecutive codes. A variant does the same with
random codes generated ahead of time into a table, each server taking a batch; it trades the
counter for a table of unused keys to store and hand out.

> **Say it in the room:** "Each server takes a block of a thousand numbers at once, so it
> coordinates once per thousand creates instead of once per create."

**Reach for it when** you want counter-short codes and creates that survive a short allocator
outage. **Not when** the codes must be secret: a scramble hides order, it is not encryption.

**Approach 4 — Snowflake-style IDs.** Twitter built Snowflake in 2010 when it moved from MySQL to
Cassandra, which has no sequence to count with. Each ID packs a timestamp (41 bits of milliseconds,
about 69 years from a custom start date), a machine number (10 bits, up to 1,024 machines) and a
per-machine sequence (12 bits, 4,096 per millisecond). Machines never talk to each other, and IDs
sort roughly by time. Instagram chose a similar layout in 2012, generated inside PostgreSQL: 41 bits
of time, 13 bits of shard, 10 bits of sequence. Its own slides name the cost: "large IDs from the
get-go". That cost is the problem here. A 64-bit ID needs up to 11 base62 characters, not 7. And a
shortener gets nothing from time order. There is also a clock to trust: Snowflake refuses to make
IDs if a machine's clock goes backwards.

> **Say it in the room:** "Snowflake solves no-coordination and time order. A shortener needs
> neither as much as it needs 7 characters."

**Reach for it when** IDs are internal keys for rows across many shards and time order helps. **Not
when** a human types or prints the ID.

**Approach 3 *(Preferred)*.** Pre-allocated ranges keep codes at 7 characters, need no collision
check on the write path, and touch the allocator once per thousand creates, so creates keep working
through a short allocator outage. The scramble hides growth from competitors. The cost: one more
small service to run, and codes that are not secret.

### Deep dive 2 — redirect: 301 or 302, and counting clicks

Now follow one click. A browser asks for `/aZ3k9Qx`. The server finds the long URL. Which status
code goes back?

**Approach 1 — 301 Moved Permanently.** The HTTP standard says a 301 means the resource has moved
for good, and that a 301 may be cached by default unless the server says otherwise. So the browser
can remember it. The second time the same person clicks, the browser goes straight to the long URL
and your server never hears about it. That saves load. It also loses that click, and it means a
link you later disable may keep working in that browser.

> **Say it in the room:** "A 301 lets browsers skip us next time, which is cheap and loses the
> click."

**Reach for it when** a link never changes and nobody counts clicks. **Not when** links can expire,
be disabled or need analytics.

**Approach 2 — 302 Found (or 307).** The standard says a 302 means the resource is there for now,
and the client should keep using the original link for future requests. A 302 is not cached by
default. So every click comes back to you, which is what click counts, expiry and takedown need. A
307 behaves the same but forbids the browser from changing POST to GET; for a link someone clicks,
which is always a GET, the two act alike.

> **Say it in the room:** "I'd send a 302, because every click has to reach us for counting, expiry
> and takedown to work."

**Reach for it when** clicks, expiry or takedown matter. **Not when** every request reaching you is
pure waste.

**Approach 3 — a 302 with an explicit cache lifetime.** Send the 302 with a short
`Cache-Control` lifetime: `private` so shared caches such as CDNs (content delivery networks) do
not keep it unless you choose, and a few minutes of `max-age`. A repeat click in the same browser
within those minutes skips you; anything later comes back. You choose the trade: load saved against
clicks missed and how fast a disable takes effect.

**Approach 3 *(Preferred)*.** It keeps the control a 302 gives and lets you dial how much load
caching saves, with the lifetime equal to the "disabled within five minutes" target. The cost:
repeat clicks inside that window are not counted, so click counts are a floor, not an exact number.

Then the counting itself. The redirect must not write to the database on every click. It writes a
small click event to a log or queue (lesson 2.5) and answers at once. A worker reads the log and
adds clicks into per-link, per-hour totals. If the log is slow, redirects still work; counts arrive
late.

### Deep dive 3 — read-heavy caching and the CDN

Back to the viral link at 40,000 redirects a second. Where do those reads land?

**Approach 1 — the database alone, with read copies.** Primary-key lookups are fast, and a few read
replicas (lesson 3.1) spread the load. But each replica copies the whole table to serve a small hot
set, and a new link may not have reached the replica yet — the creator's first click could miss it.

**Approach 2 — cache-aside in memory.** The redirect service looks in an in-memory cache first. On a
miss it reads the database, puts the answer in the cache with a lifetime, and returns it. The hot set
is about 5 GB, so one cache machine holds it, with a copy for safety. Two details make it hold up.
Cache misses as well as hits: someone scanning random codes would otherwise send every guess to the
database, so a "no such code" answer is kept for a minute. And when a viral link expires from the
cache, let one request refill it while the others wait, instead of a thousand reading the database
at once — a stampede (lesson 2.4).

**Approach 3 — a CDN in front of the redirect.** Let the CDN's servers near the user answer the most
popular redirects, with a shared-cache lifetime of a minute or two. Most viral traffic then never
reaches you. The cost: every click the CDN answers is a click your log never sees, so counts must
come from the CDN's own logs, and a disable must also purge the CDN.

**Approach 2 *(Preferred)*, with approach 3 added when traffic demands it.** The in-memory cache
alone handles the estimated peak, keeps every click visible and keeps takedown simple. Add the CDN
when peaks grow past what the redirect service and cache can carry, and accept counting from two
places. Whatever caches the answer, its lifetime is capped at the link's expiry: a cached answer
must never outlive the link.

### Deep dive 4 — custom aliases and expiry

A user asks for `/spring-sale`. What stops two users getting it, and what stops it colliding with a
generated code?

**Approach 1 — one namespace, one unique key.** Aliases and generated codes live in the same column
with the same primary key. Creating an alias is insert-if-absent: if the row exists, answer `409
Conflict`. The database decides who wins when two users ask at the same moment. What if a user takes
`aZ3k9Qx` as an alias, and the generator later produces the same code? The insert fails, and the
generator takes its next value. Keep a list of reserved words (`api`, `login`, `admin`) the alias
cannot use, so no alias shadows a route of your own.

**Approach 2 — separate namespaces.** Generated codes are always exactly 7 characters; aliases must
be a different length or contain a character such as `-` the generator never uses. Then the two can
never meet. The cost: rules users must learn, and a check that must stay in step with the generator.

**Approach 1 *(Preferred)*.** One rule — the primary key — covers both cases and every race. The cost
is a rare failed insert in the generator, which it already handles.

**Expiry.** The redirect checks `expires_at` on every read. An expired link answers `410 Gone`: the
standard says it means the resource was removed on purpose and will not come back. A background job
deletes old rows later; nothing depends on it running on time. An expired code is never reused.

### Deep dive 5 — abuse

A shortener hides where a link goes. That makes it a gift for phishing and malware. What do you put
in the way?

**Approach 1 — check at create time.** Look the long URL up in a list of known unsafe sites before
saving it. Google's Safe Browsing lookup is one such list, with threats such as malware and social
engineering. Cheap and fast, but a site that is clean today can turn bad next week.

**Approach 2 — keep checking.** A background job re-checks links that are getting clicks. A flagged
link is disabled: its row is marked, its cache entry is removed and, if there is a CDN, it is purged.
Clicks then get `410 Gone` or a warning page.

**Approach 3 — slow down creators.** Limit how many links one account or address can make in an
hour (capstone C2). Require an account for high volumes.

**All three *(Preferred)*, layered.** No single check catches everything. The cost is a small delay
on create, a worker to run, and a takedown path that must reach every cache within the five-minute
target. One more guard: scrambled codes stop people walking through your links in order, but they
are not a secret. A link that must stay private needs sign-in, not a short code.

### Final architecture

```mermaid
flowchart LR
  subgraph Read["Redirect path"]
    direction TB
    B[Browser] --> CDN["CDN<br/>(when needed)"]
    CDN --> R["Redirect<br/>service"]
    R --> C[("Cache")]
  end
  subgraph Store["Data"]
    direction TB
    DB[("Links<br/>database")]
    L[["Click log"]] --> AG["Count<br/>worker"]
    AG --> T[("Click<br/>totals")]
  end
  subgraph Write["Create path"]
    direction TB
    A[App] --> W["Create<br/>service"]
    W --> K["Range<br/>allocator"]
    S["Abuse<br/>checker"]
  end
  R -->|miss| DB
  R --> L
  W --> DB
  S --> DB
```

The redirect path reads and never waits on a write. The create path takes codes from ranges, checks
the URL and writes one row. Clicks go to a log and become totals later. The abuse checker disables
rows and purges caches.

**Failure modes.**

| What fails | What the user sees | What limits it |
|------------|--------------------|----------------|
| Cache down at peak | Slower redirects; the database takes every read | A second cache copy; the database sized to survive a cold cache for minutes; one refill per key |
| Range allocator down | Nothing, for a while | Each server holds its current range; creates stop only when ranges run out |
| Database primary down | Redirects keep working from cache and replicas; creates fail | Promote a replica (lesson 2.2); redirect path never needs the primary |
| Click log slow or down | Nothing; counts arrive late | Redirect writes the event and moves on; drop events rather than slow redirects |
| Phishing link created | A few clicks before it is caught | Check at create, re-check later, takedown that purges caches |

### What each level shows

| Level | The answer shows |
|-------|------------------|
| Mid | Sizes the code length from the estimates, generates unique codes with a counter or a hash and says how collisions are handled, puts a cache in front of the redirect |
| Senior | Compares the four ways to make codes on length, coordination and guessability; picks 302 over 301 because of clicks, expiry and takedown; caches misses and stops stampedes; keeps clicks out of the links table |
| Staff | Sets the redirect's availability target above the create's and designs so creates can fail without redirects failing; treats abuse and takedown as part of the design, including cache purge; names when to add a CDN and what it costs in analytics |

</details>

## 5. Diff

Put your cold attempt beside the reference design. Write down three things the reference has that
yours missed, and for each one, one sentence on why it matters. If you find fewer than three, look
again at the failure modes and at how clicks are counted.

## 6. Twists

### Twist 1 — now 100×

Redirects grow to 4 million a second at peak, and new links to 4,000 a second. What changes first?

<details>
<summary>Answer</summary>

Re-run the estimates. Writes at 4,000 a second still fit a well-run database, but the table grows
to over a trillion rows in ten years, so codes need 8 characters (62⁸ is about 218 trillion) and the
table is split by code across many databases (lesson 3.3). The range allocator still works: larger
ranges, more servers. Redirects at 4 million a second are the first thing to break: the CDN is no
longer optional, and the in-memory cache becomes a cluster split by code. Click events become a
partitioned log (lesson 3.6). Nothing about the API changes.

</details>

### Twist 2 — a region fails

The region holding the database goes dark. What still works?

<details>
<summary>Answer</summary>

Redirects should. Copy the links table to a second region; links change rarely, so a copy a few
seconds behind is fine for reads (lesson 3.8). The CDN and the second region's caches keep answering.
Creates can stop until the primary moves, or the number space can be split between the regions —
each region's allocator owns its own half — so both create at once without clashing. Ranges make
that easy: a number from one half can never be handed out by the other. The one thing that may be lost is a link created in the last seconds
before the failure, and its creator can make it again.

</details>

### Twist 3 — the product changes

Marketing wants to change where a printed link points after the campaign starts.

<details>
<summary>Answer</summary>

That breaks "a code always points to the same place", so look at everything that relied on it. The
redirect must be a 302 — a cached 301 would keep sending people to the old page. Every cache lifetime
becomes the delay before the change takes effect, so editing a link must clear the cache entry and
purge the CDN. Keep the history of where a link pointed, so the click totals can be split by
destination. And abuse checks must run on every edit, not only on create: otherwise a harmless link
can be pointed at a phishing page after it has passed the check.

</details>

## 7. Build a slice

Build short-code generation and the redirect on one box — the lab from lesson 1.10, with this
capstone's choices. Any language. A database with a unique key is required; a cache is optional.

**What to build.**

1. A range allocator that hands out blocks of counter values, never the same block twice.
2. A code generator that uses its current block, asks for a new one when it runs out, scrambles the
   number reversibly and writes it as 7 base62 characters.
3. `POST /links` and `GET /{code}` as in the reference API, including aliases, expiry and the
   `404`, `409` and `410` answers.

**Interface.** Signatures only; the bodies are yours.

<div class="code-tabs">

```ts
interface RangeAllocator {
  nextRange(size: number): Promise<{ start: bigint; end: bigint }>; // end exclusive
}

interface CodeGenerator {
  next(): Promise<string>; // 7 characters, [0-9A-Za-z]
}

function encodeBase62(n: bigint, width: number): string;
function decodeBase62(code: string): bigint;
function scramble(n: bigint): bigint;   // reversible over [0, 62^7)
function unscramble(n: bigint): bigint;
```

```python
class RangeAllocator(Protocol):
    async def next_range(self, size: int) -> tuple[int, int]: ...  # end exclusive

class CodeGenerator(Protocol):
    async def next(self) -> str: ...  # 7 characters, [0-9A-Za-z]

def encode_base62(n: int, width: int) -> str: ...
def decode_base62(code: str) -> int: ...
def scramble(n: int) -> int: ...    # reversible over [0, 62**7)
def unscramble(n: int) -> int: ...
```

</div>

**Tests that prove it.** Write these first; each must fail before your code makes it pass.

| Test | Given | Expect |
|------|-------|--------|
| Base62 round trip | 0, 61, 62, 125 and 62⁷ − 1 | decoding the encoding gives the number back; 125 encodes to `"21"` before padding |
| Fixed width | any number below 62⁷ | exactly 7 characters |
| Scramble is a permutation | 100,000 consecutive numbers | 100,000 distinct outputs, each below 62⁷, each unscrambling to its input |
| Scramble hides order | numbers 1 and 2 | codes that do not differ only in the last character |
| Ranges never overlap | two allocators calling at the same time, 1,000 times each | no value appears in two ranges |
| Range refill | a generator with a range of 3 | the fourth `next()` asks for a new range and still returns a unique code |
| No duplicate codes | 10 concurrent clients making 10,000 links | 10,000 distinct codes |
| Redirect | a created link | `GET /{code}` returns `302` with the long URL in `Location` and a `Cache-Control` lifetime |
| Unknown code | a code never created | `404`, and a second request does not reach the database |
| Alias taken | two creates with the same alias at the same time | one `201`, one `409` |
| Alias meets generator | an alias equal to the generator's next code | the generator skips it and returns another code |
| Expiry | a link whose expiry has passed | `410`, even if it was cached before it expired |
| Click counted | 5 redirects of one code | its total reaches 5 after the count worker runs, and no redirect wrote to the links table |

Check the redirect from the wire as well: `curl -i http://localhost:3000/<code>` should show the
status line, `Location` and `Cache-Control`, and no body worth reading.

## 8. Rubric

Score your cold attempt, then the redo seven days later. 80 or more on two cold attempts is mastery.

| Area | What earns the points | Points |
|------|----------------------|--------|
| Requirements | Create and redirect, optional alias, expiry and clicks; scope said aloud; redirect availability set above create's; codes never reused | 10 |
| Estimation | Writes and peak redirects a second from stated assumptions; total links over years; code length from 62ⁿ; hot set sized for one cache | 10 |
| API | `POST /links` returns the link; `GET /{code}` answers with a redirect and `Location`; `404`, `409` and `410` placed correctly | 10 |
| Data model | Code as primary key; expiry and disabled fields; clicks kept out of the links table | 10 |
| High-level design | Redirect and create paths split; cache-aside on the redirect path; five to seven boxes | 10 |
| Deep dive | At least two ways to make codes compared on length, coordination and guessability, one chosen with its cost; 301 vs 302 decided by clicks and takedown | 20 |
| Failure modes | Cache down, code source down and database down each with what the user sees; stampede and random-code scans handled | 10 |
| Trade-offs | Each choice names what it costs: wasted ranges, counts as a floor, CDN hides clicks, scramble is not secrecy | 10 |
| Communication | Drives the steps in order, states assumptions before arithmetic, follows a redirect and names what was skipped | 10 |
| **Total** | | **100** |

## Further reading

- IETF, *RFC 9110: HTTP Semantics*, sections 15.4.2–15.4.9 (301, 302, 307, 308), 15.5.11 (410) and
  15.1 (heuristically cacheable codes) — <https://www.rfc-editor.org/rfc/rfc9110>.
- IETF, *RFC 9111: HTTP Caching*, sections 4.2.2 and 5.2.2 (`no-store`, `private`, `s-maxage`) —
  <https://www.rfc-editor.org/rfc/rfc9111>.
- Twitter, *Snowflake*, the 2010 release README — <https://github.com/twitter-archive/snowflake/tree/snowflake-2010>,
  and the announcement — <https://blog.x.com/engineering/en_us/a/2010/announcing-snowflake>.
- Mike Krieger, *Sharding @ Instagram*, SFPUG, April 2012, slides 120–139 —
  <https://media.postgresql.org/sfpug/instagram_sfpug.pdf>, and Instagram Engineering, *Sharding &
  IDs at Instagram* — <https://instagram-engineering.com/sharding-ids-at-instagram-1cf5a71e5a5c>.
- Kay Kremerskothen, *Ticket Servers: Distributed Unique Primary Keys on the Cheap*, Flickr, 2010 —
  <https://code.flickr.net/2010/02/08/ticket-servers-distributed-unique-primary-keys-on-the-cheap/>.
- PostgreSQL, *INSERT* (`ON CONFLICT`) — <https://www.postgresql.org/docs/current/sql-insert.html>.
- Google, *Safe Browsing Lookup API (v4)* — <https://developers.google.com/safe-browsing/v4/lookup-api>.
