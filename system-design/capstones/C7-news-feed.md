---
id: "C7"
title: News feed
part: 5
level: intermediate
prerequisites: ["2.4"]
objectives:
  - Choose between fan-out on write, fan-out on read and a hybrid for a feed, and justify the choice with the read:write ratio and the follower spread
  - Estimate the write cost of delivering one post to every follower, and show why one account with millions of followers breaks pure fan-out on write
  - Shape a timeline cache as a capped list of post ids and turn those ids into posts at read time
  - Page a feed with a cursor and explain why an offset repeats or skips posts while new ones arrive
  - Place ranking, media delivery and new-post updates in the design without changing its core
  - Name the hot keys in a feed and give one fix for each
status: draft
last_verified: 2026-12-07
---

## Prompt

The interviewer reads it to you:

> Design the home feed for a social app like Twitter or Instagram. People follow other people. When
> they open the app, they see posts from the people they follow, newest first.

That is all you get. Set a timer for 45 minutes and design it alone, on paper or in Excalidraw,
before you read on. Use the seven steps from lesson 0.2.

## Spot the pattern

<details>
<summary>The signals, and the principle they point to</summary>

**Signals.** "Follow" means a graph: one person is followed by many. "Home feed" means each reader
sees a different list, built from many writers. "Like Twitter or Instagram" means hundreds of
millions of readers and a few accounts with tens of millions of followers. "Newest first" means
time is the sort key, and new posts land at the top while the reader scrolls.

**Principle.** Delivering one post to many followers is called **fan-out**. You can do that work
when the post is written, so every follower's feed is ready to read (**fan-out on write**, or push).
Or you can do it when a follower opens the app, by gathering the latest posts of everyone they
follow (**fan-out on read**, or pull). The question is the classic feed trade-off: pay at write time
or at read time. The twist that makes it interesting is skew. Most people have a few hundred
followers. A few have tens of millions, and for them the answer flips.

The course's "find it by problem" table puts this prompt under two headings: scaling reads and hot
keys.

</details>

## Guided pass

Answer each question in writing before you open its hint.

**1. Requirements.** What must the feed do, and what is out of scope? How fresh must a new post be,
and for whom?

<details>
<summary>Hint</summary>

Functional: post (text, maybe a photo), follow and unfollow, read the home feed newest first, a page
at a time. Keep out: comments, likes, search, direct messages, recommendations from people you do
not follow (unless the interviewer wants them). Non-functional: reading the feed is the hot path, so
give it a latency target. Freshness has two audiences. The author must see their own post at once
(read-your-writes, from lesson 0.2). Followers may see it a few seconds later (eventual
consistency). Ask that second number aloud; it decides how much work you can do in the background.

</details>

**2. Estimates.** How many feed reads and posts a second? What is the read:write ratio? How many
timeline writes does one post cause?

<details>
<summary>Hint</summary>

Pick numbers and say them. The last one is the one most candidates skip: one post written once is
delivered once per follower. Multiply posts by average followers. Then do the same sum for the
biggest account on the platform.

</details>

**3. API.** Which calls does the phone make? How does it ask for the next page?

<details>
<summary>Hint</summary>

Create a post, follow, unfollow, read the feed. The feed call takes a page size and a cursor
(lesson 1.3), not a page number. Ask yourself what happens to "page 2" when ten new posts arrive
while the reader is on page 1.

</details>

**4. Data.** What are the entities? What is stored once, and what is a copy made for speed?

<details>
<summary>Hint</summary>

Users, posts, follows, media. Posts and follows are the facts. A user's ready-made timeline is a
copy derived from them, which is denormalisation (lesson 1.4): fast to read, and every write must
keep it right. Decide what that copy holds: whole posts or only their ids.

</details>

**5. High-level design.** Draw the write path of one post and the read path of one feed open.

<details>
<summary>Hint</summary>

Two paths, drawn separately. Write: the post is saved, then something delivers it to followers. Do
that delivery inside the request, or after it? Read: where does the list of post ids come from, and
where do the posts themselves come from?

</details>

**6. Deep dive.** An account with 100 million followers posts. Walk through what your design does.

<details>
<summary>Hint</summary>

Count the writes. Time them. Then ask whether a follower of that account would rather wait five
minutes for the post, or have the post fetched when they open the app.

</details>

**7. Failure modes.** The timeline cache loses a machine. A post is deleted after delivery. A
reader unfollows someone. What happens in each?

<details>
<summary>Hint</summary>

Treat the cache as rebuildable, not as the source of truth. Treat a delivered id as a pointer that
can go stale, and check it when you turn ids into posts.

</details>

## Reference design

Open this only after the guided pass.

<details>
<summary>Reference design</summary>

### Requirements

**Functional.**

- A user writes a post: text, and optionally photos or a video.
- A user follows and unfollows other users.
- A user opens the home feed and sees posts from the people they follow, newest first, 20 at a
  time, and keeps scrolling.
- A user who keeps the app open learns that new posts are waiting.

**Out of scope**, said aloud: comments, likes, search, direct messages, and posts from accounts the
user does not follow. Ranking is in scope as a design question (a deep dive below), not as a model.

**Non-functional.**

- Feed reads: 99% answered within 200 ms, not counting photos, which load from a CDN.
- Freshness: the author sees their post at once; followers see it within about 5 seconds in the
  normal case. An account with millions of followers may take longer to reach everyone; say so and
  ask if that is acceptable.
- Availability over consistency for reads: a feed that is a few seconds stale is fine, a feed that
  does not load is not.
- A post, once acknowledged, is never lost. A timeline may be lost and rebuilt.

### Estimates

The numbers are the interviewer's, not any company's. Assume 200 million daily users, each opening
the feed 10 times a day; 50 million posts a day; each user follows 200 accounts on average.

**Reads.** 200,000,000 × 10 = 2 billion feed opens a day. Divide by 100,000 seconds (lesson 0.3's
rounding): 20,000 a second on average. Peak at three times: 60,000 a second.

**Writes.** 50,000,000 posts a day ÷ 100,000 = 500 a second, 1,500 at peak. The read:write ratio is
2 billion to 50 million, 40 to 1. Make reads cheap.

**Deliveries.** Here is the number that shapes the design. Each follow is one edge in the graph, so
if users follow 200 accounts on average, posts reach 200 followers on average. 50 million posts × 200
= 10 billion timeline insertions a day: 100,000 a second on average, 300,000 at peak. For scale,
Twitter's 2012 talk on timelines reported about 300,000 deliveries a second and 30 billion a day,
from about 400 million tweets a day. Same order of size.

**The tail.** One account with 100 million followers posts once. That is 100 million insertions for
one post. Twitter's 2012 figure was 3.5 seconds, at the median, to deliver to one million followers.
At that pace, 100 million takes about six minutes, and while it runs it competes with everyone
else's deliveries.

**The pull side.** If nothing is precomputed, each feed open reads the recent posts of 200 accounts
and merges them. 60,000 opens a second × 200 = 12 million lookups a second at peak. Reads become the
expensive side.

**Timeline cache.** Keep the newest 500 entries per user. Twitter's slides show each entry as a post
id (8 bytes), an author id (8 bytes) and 4 bytes of flags: about 20 bytes. 500 × 20 bytes = 10 KB a
user. For 200 million users, 2 TB; double it for the cache's own overhead, 4 TB. Lesson 0.3 put the
largest general-purpose server at 768 GiB of memory, so this is a sharded cache of tens of machines
with replicas, not one box.

**Posts.** 50 million × 1 KB = 50 GB a day, about 18 TB a year: a sharded store. The hot set is
recent posts. Meta's TAO team calls this creation-time locality: a data item is likely to be read if
it was recently created. Two days of posts, 100 GB, fit in a post cache of a few machines.

**Media.** 60,000 feed screens a second × 10 photos × 200 KB = 120 GB a second. No app server sends
that. Photos go through a CDN (lessons 1.9 and 0.3).

What do the estimates settle? Reads beat writes 40 to 1, so precompute. But one account can turn one
post into 100 million writes, so do not precompute for everyone.

### Core entities

- **User** — someone who posts and reads.
- **Follow** — a directed edge: follower → followee. Many-to-many between users.
- **Post** — authored by one user, immutable except for deletion.
- **Media** — a photo or video attached to a post, stored as files in object storage.
- **Timeline** — one user's ready-made list of post ids. A derived copy, not a fact.

### API

```http
POST /posts
{ "text": "...", "mediaIds": ["m_81f2"] }
→ 201 { "postId": "p_0193..." }

POST /media/uploads           → 200 { "mediaId": "m_81f2", "uploadUrl": "<presigned URL>" }

PUT    /users/{id}/follow     → 204
DELETE /users/{id}/follow     → 204

GET /feed?limit=20&cursor=<opaque>
→ 200 { "posts": [ ... ], "nextCursor": "<opaque>" }

GET /feed/new?since=<newest post id the client has>
→ 200 { "count": 7 }
```

The user comes from the session, never from the URL, so one user cannot read another's feed by
changing a parameter. Media uploads go straight to object storage through a presigned URL (lesson
1.9), so large files never pass through the post service. `PUT` and `DELETE` on follow are
idempotent: sending either twice leaves the same state. `POST /posts` takes an idempotency key in a
header, so a retry on a bad network does not post twice.

The feed takes a cursor, not a page number. The deep dive on pagination says why.

### High-level design

```mermaid
flowchart LR
  C[Phone] --> API[API servers]
  subgraph Write path
    direction TB
    PS[Post service] --> PDB[(Post store)]
    PS --> Q[[Fan-out queue]]
    Q --> FW[Fan-out workers]
  end
  subgraph Read path
    direction TB
    FS[Feed service] --> TC[(Timeline cache)]
    FS --> PC[(Post cache)]
  end
  API --> PS
  API --> FS
  FW --> G[(Follow graph)]
  FW --> TC
  C -. photos .-> CDN[CDN]
```

**Write path.** The post service saves the post and returns `201` to the author at once. The phone
shows the post at the top of the author's own feed straight away; that is the author's
read-your-writes. The post service then puts a "deliver post p" job on a queue. Fan-out workers take
the job, read the author's followers from the follow graph in batches, and add the post id to the
front of each follower's timeline in the cache.

Why a queue and not a loop inside the request? Because delivery to 200 followers is 200 writes, and
to 100 million it is minutes. The author should not wait for either.

**Read path.** The feed service reads the first 20 ids from the user's timeline, then fetches those
20 posts from the post cache in one batched call, falling back to the post store on a miss. It
returns posts with author names and photo URLs that point at the CDN.

This is fan-out on write. The deep dives test it and change it.

### Data model

| Table | Fields | Key and index |
|-------|--------|---------------|
| `user` | `id`, `name`, `avatar_key`, `follower_count` | `id` |
| `follow` | `follower_id`, `followee_id`, `created_at` | primary key (`follower_id`, `followee_id`); index on (`followee_id`, `follower_id`) |
| `post` | `id`, `author_id`, `text`, `created_at`, `deleted_at` | `id`; index on (`author_id`, `id`) |
| `media` | `id`, `post_id`, `object_key`, `kind`, `width`, `height` | `id`; index on `post_id` |

`follow` is a join table (lesson 1.4) read in both directions. "Who do I follow?" reads by
`follower_id`. "Who follows me?" is the fan-out workers' question, so it gets its own index on
`followee_id`.

The post id is time-ordered: like a UUID v7 from lesson 1.4, it starts with the creation time. So
sorting by id is sorting by time, and an id is a valid cursor on its own.

`follower_count` is a copy of a count. It is there because the fan-out workers must decide cheaply
whether an author is a "celebrity", and counting 100 million rows per post is not cheap.

The **timeline cache** sits outside the database: key `timeline:{user_id}`, value a list of
(`post_id`, `author_id`) pairs, newest first, capped at 500. The **author index** is a second small
list per author, `posts:{author_id}`, holding their newest post ids. Both are derived. Both can be
rebuilt from `post` and `follow`.

At this size the post store and follow graph are sharded. Shard `post` by post id and `follow` by
`follower_id`, with a second copy keyed by `followee_id` for fan-out. Lesson 3.3 covers sharding;
here it is enough to say it.

### Deep dive 1 — When does a post reach its followers?

Follow one post. Ada has 300 followers and posts a photo at 19:00.

**Approach 1: fan-out on write.** The worker reads Ada's 300 followers and adds her post id to 300
timelines. At 19:01 Ben opens the app; his feed is one cache read plus one batched post fetch. Reads
are as cheap as they get. Twitter ran its home timeline this way in 2012, with a Redis list per user
and deliveries pipelined 4,000 destinations at a time.

The costs: writes multiply by followers, and storage holds a copy of every id in every timeline,
including the timelines of people who will not open the app this week. And it fails on the tail:
Twitter's own slides say fan-out "can be really slow", especially for high follower counts.

**Reach for it when** reads far outnumber writes and follower counts are bounded. **Not when** a few
accounts have millions of followers, or the feed order must change often.

**Approach 2: fan-out on read.** Nothing happens at write time except saving the post. At 19:01
Ben's feed service reads the list of 200 people he follows, fetches each one's newest posts from the
author index, merges them by time and returns the top 20. Writes are cheap and storage holds each
post once. Unfollowing works instantly, because nothing was copied.

The cost is every read: 200 lookups and a merge, 12 million lookups a second at our peak. This is
not a straw man. LinkedIn's 2016 feed rebuild chose fan-out on read on purpose: its relevance scores
are computed per query, so a new ranking model can be tested without re-ordering stored feeds, and
it measured the fan-out-on-write data at 62 times the size. Meta describes Facebook pages as
assembled on the fly in a few hundred milliseconds from hundreds of items in its social graph store.
Practitioners disagree, and both sides run at huge scale.

**Reach for it when** feeds are heavily ranked and change with every model update, or follow lists
are small. **Not when** reads dominate and must be cheap, with a plain time order.

**Approach 3: hybrid — push for most, pull for the few (*Preferred*).** Fan out on write for
ordinary accounts. Mark accounts above a follower threshold as celebrities and do not fan them out.
At read time, the feed service takes the precomputed timeline and merges in the newest posts of the
few celebrities the reader follows, from their author indexes. Most people follow a handful of
such accounts, so the read cost is a handful of extra lookups, not 200.

Why preferred? Because it puts each cost where it is smallest. The 40-to-1 read ratio argues for
push; the 100-million-follower account argues for pull. The hybrid takes both arguments seriously.
Yahoo Research's 2010 *Feeding Frenzy* paper showed the deeper version: the best result comes from
deciding push or pull per author-and-reader pair, by comparing how often the author posts with how
often the reader reads. A reader who opens the app hourly and follows someone who posts weekly
should get pushes. A reader who opens the app weekly should not have hourly posts pushed at them. A
follower-count threshold is the simple form of that rule; say the threshold is a number you tune
from measurements, not one you know.

One more cut from Twitter's design: deliver only to timelines that exist in the cache. Their workers
used a list command that adds only to lists already present, so a user whose timeline is not in the
cache gets no pushes. When they return, their timeline is rebuilt by pulling, once.

> **Say it in the room:** "Push for ordinary accounts, because reads outnumber writes forty to one.
> Pull for accounts over a follower threshold, because one of their posts would be 100 million
> writes. The read merges the two."

**Reach for it when** the follower spread is skewed, which on a social app it always is. **Not
when** every account has a similar, small audience; then pure push is simpler.

### Deep dive 2 — What is in a timeline, and how does it become posts?

Ben opens the app. What does his timeline actually hold?

**Approach 1: whole posts in the timeline.** One read returns everything to render. But Ada's photo
caption is now copied into 300 timelines. If she edits or deletes it, 300 copies are wrong. At 1 KB
a post and 500 posts a timeline, the cache grows from 2 TB to 100 TB.

**Reach for it when** posts are tiny and never change. **Not when** posts can be edited, deleted or
hidden.

**Approach 2: a capped list of post ids, then hydrate (*Preferred*).** The timeline stores only
(`post_id`, `author_id`), about 20 bytes each, newest first, capped at 500 entries. A new id goes on
the front and the oldest falls off the end; Redis documents exactly this pair of operations as the
way to keep a list from growing past a size. The feed service takes 20 ids and then **hydrates**
them: one batched fetch from the post cache turns ids into posts, authors and photo URLs.

Hydration is also where correctness lives. Deleted posts come back marked deleted and are dropped.
Posts by someone Ben has since unfollowed or blocked are filtered out. The timeline can be a little
wrong because the read checks it.

Why preferred? The fact is stored once, in `post`; the timeline is an index into it. Edits and
deletes need no fan-out. The cost is a second round trip per page, which is a cache read inside one
data centre: well under a millisecond each, per lesson 0.3's numbers.

What about scrolling past entry 500? Fall back to pull: read the author indexes of everyone Ben
follows for posts older than the last id. Almost nobody scrolls that far, so the expensive path is
rare.

> **Say it in the room:** "The timeline holds ids, capped at a few hundred. The read hydrates them
> from a post cache, and that step drops deleted posts and unfollowed authors."

**Reach for it when** posts change after delivery or are larger than an id. **Not when** never.
This is the default.

### Deep dive 3 — The next page, while new posts arrive

Ben reads page 1: posts 1 to 20. While he reads, 10 new posts land at the top of his timeline.

**Approach 1: offset.** He asks for `?page=2`, which means "skip 20, take 20". But the first 20 are
now the 10 new posts and the top 10 of the old page 1. So page 2 starts with 10 posts he has already
seen. If posts were deleted instead, he would skip some. Lesson 1.3 showed the same drift on a
database list.

**Reach for it when** the list does not change while it is read. **Not when** it is a feed.

**Approach 2: cursor (*Preferred*).** The response carries `nextCursor`, an opaque token that
encodes "after post id X". Page 2 is "the 20 entries older than X". New posts at the top do not move
X, so nothing repeats or goes missing. Because post ids are time-ordered, the cursor needs nothing
else. X's API works this way: the client passes back an opaque token and is told not to parse it.

The cost: no page numbers and no jumping to page 7. A feed never needs either.

> **Say it in the room:** "Cursor, not offset. The cursor is the last post id; new posts at the top
> can't shift page two."

**Reach for it when** the list grows at the top while people scroll. **Not when** users must jump
to a numbered page.

### Deep dive 4 — Ranked, not just newest first

The interviewer says: "Product wants the best posts first, not the newest." Does the design
survive?

Instagram announced in 2016 that its feed would move from time order to ranked, saying people missed on average 70
percent of their feeds. Its 2023 explanation describes the shape: first define the set of posts to
rank, then score them with signals such as the reader's own activity, the post's popularity and age,
and the reader's history with the author, then apply rules such as not showing too many posts from
one person in a row. X's published code has the same three stages: gather candidates, rank them with
a model, filter.

**Approach 1: rank at write time.** Store each timeline in score order. But a score depends on the
reader and on time, and it changes as likes arrive. Every model change would mean rewriting every
timeline. LinkedIn named exactly this as its reason to build feeds at read time.

**Reach for it when** the score is fixed when the post is written. **Not when** the model changes
weekly.

**Approach 2: the timeline is a candidate source; rank at read (*Preferred*).** Keep the timeline in
time order, as above. At read, take its newest few hundred ids plus the celebrity posts, hydrate
them, score them with a ranking service, apply the rules, and return the top 20. The core design
does not change; one step is added between hydrate and return.

Paging a ranked list needs one more idea. A cursor of "after post X" no longer works, because the
order is not by id. Store the ranked list for this session for a while, and let the cursor be a
position in that stored list. Scores can move between page 1 and page 2; the stored list keeps the
scroll consistent.

> **Say it in the room:** "The precomputed timeline becomes the candidate list. Ranking runs at
> read time on a few hundred candidates, so a new model needs no rewrite."

**Reach for it when** the product wants ranking. **Not when** the product promises strict time
order; then skip the step.

At design level that is enough. The model itself is not the system design question; where it runs,
on how many candidates, and in what latency budget, is.

### Deep dive 5 — Photos and video

Ada's photo is 2 MB. Ben's screen shows a 200 KB version.

**Approach 1: serve media from the app servers.** 120 GB a second at peak. No.

**Approach 2: object storage behind a CDN (*Preferred*).** The phone uploads straight to object
storage with a presigned URL (lesson 1.9). A background job makes the sizes each screen needs and
stores them beside the original. The post holds only the media's object key; hydration turns it
into a CDN URL. Media objects never change after processing, so the CDN can cache them for a long
time. Facebook's 2013 study of its photo serving found that requests for a photo fall away as it
ages, which is why edge caches answer most of the traffic.

> **Say it in the room:** "Posts carry a media key, not bytes. Photos go to object storage by
> presigned upload and reach readers through a CDN, in the size the screen needs."

**Reach for it when** a feed shows photos or video. **Not when** the feed is text only.

### Deep dive 6 — New posts while the app is open

Ben has the app open. Ada posts. How does Ben find out?

**Approach 1: push each post down a persistent connection.** Every open phone holds a connection,
and the server sends each new post as it is delivered. Fresh to the second. But every phone with the app open holds a connection, tens of millions at
peak, and a celebrity post becomes millions of messages at once.

**Reach for it when** seconds matter: chat, live scores. **Not when** a feed that is a minute old is
fine.

**Approach 2: poll for a count, show a "new posts" pill (*Preferred*).** Every 30 to 60 seconds,
while the app is in the foreground, the phone calls `GET /feed/new?since=<newest id>`. The server
counts entries in the timeline above that id, a cheap cache read. The phone shows "7 new posts";
a tap loads them with the same cursor logic in the other direction. X's API documents the same idea:
use "since" the newest id for new data, rather than paginating again. Twitter's 2012 timeline reads
were poll-based, at over 300,000 a second, answered in about a millisecond at the median.

Why preferred? The reader keeps control of their scroll position; posts never jump under a thumb.
The load is predictable and needs no new infrastructure. Lesson 2.9 covers the real-time options in
depth.

> **Say it in the room:** "Poll for a count every minute and show a 'new posts' pill. Readers keep
> their place, and the load is a cheap cache read."

**Reach for it when** freshness in tens of seconds is enough. **Not when** the product is a live
stream.

### Deep dive 7 — Hot keys

A key is **hot** when a share of all traffic far beyond its fair share lands on it, and so on the
one machine that owns it. A feed has three.

**The celebrity's post.** Ten million readers hydrate the same post id within minutes. One post-cache
shard takes all of it. Meta's TAO team writes that load spikes happen when a handful of objects
become extremely popular, and answers with shard migration and cloning.

**The celebrity's author index.** Under the hybrid, every follower's read pulls `posts:{author_id}`.
Same problem, same key.

**The fan-out queue.** One celebrity on the push path, or a big event, puts millions of deliveries
behind one job; Twitter reported posting rates above 12,000 a second during large events in 2012,
against a 5,000 daily average.

**Approach 1: a bigger cache machine.** It buys a factor of two. The skew is a factor of a million.

**Approach 2: copies of hot keys (*Preferred*).** Detect hot keys by counting reads per key. Copy
each hot key to several cache replicas and spread reads across them, and keep a few seconds' copy in
each feed server's own memory. A post is immutable apart from deletion, so a few seconds of
staleness costs nothing but a deleted post living a few seconds longer. For the queue, split a big
fan-out into many small jobs of a few thousand followers each, so workers share it and one
celebrity cannot block everyone behind them. The hybrid already removed the worst case: celebrities
are not fanned out at all.

> **Say it in the room:** "The hot keys are the celebrity's post and author list. They're
> immutable, so I copy them to several replicas and cache them in each server for a few seconds."

**Reach for it when** reads follow popularity, which on a social app they do. **Not when** load is
spread evenly.

### Failure modes

- **A timeline cache shard dies.** Its users have no timelines. Rebuild on read by pulling, as for a
  returning inactive user, and the replica takes over. The cache was never the source of truth.
- **The fan-out queue backs up.** Posts arrive late, never lost: the post is already saved, and the
  job waits. Alert on queue age, the time the oldest job has waited, not on queue length.
- **A worker crashes mid-delivery.** The job is retried. Adding the same post id to a timeline twice
  must not show it twice, so the insert is idempotent: skip it if the id is already there, or remove
  duplicates at hydration.
- **A post is deleted after delivery.** Hydration drops it. No fan-out of the delete is needed.
- **Unfollow.** Hydration filters the author out at once; a background job removes the ids later.
- **The ranking service is slow or down.** Fall back to time order. A feed in plain order is better
  than no feed.

### Final architecture

```mermaid
flowchart LR
  C[Phone] --> API[API servers]
  C -. photos .-> CDN[CDN] -.-> OS[(Object storage)]
  subgraph Write
    direction TB
    PS[Post service] --> PDB[(Post store)]
    PS --> Q[[Fan-out queue]]
    Q --> FW[Fan-out workers<br/>skip celebrities]
  end
  subgraph Read
    direction TB
    FS[Feed service] --> TC[(Timeline cache)]
    FS --> AI[(Celebrity<br/>author index)]
    FS --> PC[(Post cache<br/>hot-key copies)]
    FS --> RK[Ranking]
  end
  API --> PS
  API --> FS
  FW --> G[(Follow graph)]
  FW --> TC
```

One post: saved, acknowledged, queued. Workers push its id to active followers' timelines, unless
the author is a celebrity. One feed open: read the timeline, merge celebrity posts, hydrate from the
post cache, rank, filter, return 20 with a cursor. Photos come from the CDN. A poll every minute
counts what is new.

### What each level shows

| Level | The answer shows |
|-------|------------------|
| Mid | A working push design: a timeline per user, a queue for delivery, a cache, a cursor. Names fan-out on read as the other option |
| Senior | Counts deliveries, finds the celebrity case from the numbers, and builds the hybrid. Stores ids and hydrates; handles deletes, unfollows and cache loss |
| Staff | Treats push or pull as a per-pair cost decision, says practitioners disagree and why, and keeps ranking, freshness and hot keys as additions to one core rather than three new systems |

</details>

## Diff

Put your cold attempt next to the reference. Write down three things the reference has that your
attempt missed. For each, write one sentence on why it matters: which number, failure or
interviewer question would have exposed it.

## Twists

**1. Now 100×.** 20 billion feed opens a day and 5 billion posts. What breaks first, and what do you
change?

<details>
<summary>Answer</summary>

Re-run the delivery estimate first; it grows fastest. 5 billion posts × 200 followers = 1 trillion
insertions a day, about 10 million a second on average. The timeline cache grows to hundreds of TB.
Two levers. Push to fewer timelines: deliver only to users active in the last few days and rebuild
the rest on read; measure what share of followers that skips. And lower the
celebrity threshold, so more authors are pulled; the read merge grows a little, the write load
falls a lot. This is the *Feeding Frenzy* rule moving the line between push and pull as the rates
change. Everything else (post store, follow graph, caches) shards further. The design does not
change; the threshold does.

</details>

**2. A region fails.** The app runs in two regions. One goes dark at peak.

<details>
<summary>Answer</summary>

Posts are the facts: replicate the post store and follow graph across regions, so an acknowledged
post survives. Timelines are derived: do not replicate them synchronously. Users move to the
surviving region, which has cold or partial timelines for them. Rebuild on read by pulling, and
protect the store from that sudden load with a rate limit on rebuilds and a "showing older posts"
fallback. The stated requirement helps: availability over consistency, so a feed a little stale
for a few minutes is acceptable. A post written in the failed region in its last seconds may arrive
late; say how late you can accept, which is the replication lag.

</details>

**3. The product changes.** The feed should now include posts from accounts the user does not
follow, recommended for them.

<details>
<summary>Answer</summary>

Fan-out on write cannot help: there is no follow edge to push along. This is why ranked feeds lean
towards read-time work. Add a second candidate source next to the timeline: a recommendation service
that returns post ids the reader might like. The read path merges both candidate lists, hydrates,
ranks them together and applies rules such as a cap on recommended posts in a row. X's published
code splits its "For you" feed roughly half and half between in-network and out-of-network
candidates. The timeline, hydration, cursor and hot-key copies all stay; one more source feeds the
ranker.

</details>

## Rubric

| Area | What earns the points | Points |
|------|-----------------------|--------|
| Requirements | Functional list with scope cut; freshness split into author (at once) and followers (seconds); availability over consistency for reads | 3 |
| Estimation | Feed reads and posts a second with peak; read:write ratio; deliveries a day from average followers; the celebrity sum | 4 |
| API | Create post, follow, feed with limit and cursor; user from the session; media by presigned upload | 3 |
| Data model | Post, follow with an index each way, time-ordered post id; timeline named as a derived copy | 3 |
| High-level design | Separate write and read paths; delivery off the request path through a queue; cache in front of posts | 3 |
| Deep dive | Push, pull and hybrid compared with numbers; ids then hydrate; cursor over offset | 5 |
| Failure modes | Cache loss rebuilt by pull; idempotent delivery; deletes and unfollows checked at hydration | 3 |
| Trade-offs | States the cost of each choice and when the other wins; says practitioners disagree on push and pull | 3 |
| Communication | Drives the 45 minutes, says assumptions aloud, follows the interviewer's redirects | 3 |

Total 30. 24 or more, 80%, is a pass. Redo it cold in seven days.

## Further reading

- Raffi Krikorian, *Timelines at Scale*, QCon San Francisco 2012 —
  <https://www.infoq.com/presentations/Twitter-Timeline-Scalability>; slides at
  <https://speakerdeck.com/angelbotto/raffi-krikorian-twitter-timelines-at-scale>.
- Adam Silberstein, Jeff Terrace, Brian F. Cooper and Raghu Ramakrishnan, *Feeding Frenzy:
  Selectively Materializing Users' Event Feeds*, SIGMOD 2010 —
  <https://sns.cs.princeton.edu/assets/papers/2010-sigmod-silberstein.pdf>.
- Nathan Bronson and others, *TAO: Facebook's Distributed Data Store for the Social Graph*, USENIX
  ATC 2013 — <https://www.usenix.org/conference/atc13/technical-sessions/presentation/bronson>.
- Mark Marchukov, *TAO: The power of the graph*, Engineering at Meta, 2013 —
  <https://engineering.fb.com/2013/06/25/core-infra/tao-the-power-of-the-graph/>.
- Ankit Gupta, *FollowFeed: LinkedIn's Feed Made Faster and Smarter*, LinkedIn Engineering, 2016 —
  <https://www.linkedin.com/blog/engineering/feed/followfeed-linkedin-s-feed-made-faster-and-smarter>.
- Instagram, *See Posts You Care About First in Your Feed*, 2016 —
  <https://about.instagram.com/blog/announcements/see-posts-you-care-about-first-in-your-feed>.
- Adam Mosseri, *Instagram Ranking Explained*, 2023 —
  <https://about.instagram.com/blog/announcements/instagram-ranking-explained>.
- X, *the-algorithm* (source and README for the "For you" timeline) —
  <https://github.com/twitter/the-algorithm>.
- X API, *Pagination* — <https://docs.x.com/x-api/fundamentals/pagination>. Checked 2026-12-07.
- Redis, *LTRIM* (the capped-list pattern) — <https://redis.io/docs/latest/commands/ltrim/>.
- Qi Huang and others, *An Analysis of Facebook Photo Caching*, SOSP 2013 —
  <https://www.cs.cornell.edu/~qhuang/papers/sosp_fbanalysis.pdf>.
