---
id: "C6"
title: Chat app
part: 5
level: intermediate
prerequisites: ["2.9"]
objectives:
  - Choose a delivery transport for a chat app and defend it against long polling and server-sent events
  - Route a message to the connection server that holds the recipient, using a session registry
  - Deliver to an offline user with a stored message, a push notification and a sync from a cursor
  - Partition message storage by conversation and order messages with a per-conversation sequence number
  - Track sent, delivered and read with per-member cursors instead of a row per message per reader
  - Explain what end-to-end encryption takes away from the server and what it leaves
status: draft
last_verified: 2026-12-07
---

## Prompt

> Design a chat app like WhatsApp. People send messages to one person or to a group, see when
> their message was delivered and read, and see who is online.

Set a timer for 45 minutes and design it alone, on paper or a whiteboard, before you read on.

## Spot the pattern

Read the prompt again and list the words that tell you what kind of system this is. Then open the
box.

<details>
<summary>Signals and principle</summary>

**Signals.**

- "Sends to one person" and "sees who is online" → the server must speak first. The recipient's
  phone cannot ask "anything for me?" a thousand times a minute. That points to **persistent
  connections**, a connection that stays open so the server can push.
- "Delivered and read" → every message has a life after it is sent, and the sender watches it move.
  That is **delivery state**, and it needs acknowledgements in both directions.
- "A group" → one message, many readers, all of whom must see the same order. That is
  **ordering per conversation**, and **fan-out**: one write, many deliveries.
- "Online" → a fact that changes every few seconds for hundreds of millions of people, and that
  almost nobody is looking at. That is **presence**, and the trick is to compute it only for those
  who look.

**Principle.** *Persist, then push.* The message store is the truth; the open connection is only the
fast path to it. Every hard question in this design (offline users, crashed servers, a second
phone, a lost acknowledgement) has the same answer: the client catches up from the store, from a
position it remembers. Lesson 2.9 covers the transports; this capstone is about what you build on
top of them.

</details>

## Guided pass

Answer each checkpoint in writing before you open its hint. The steps are the seven from lesson 0.2.

### 1. Requirements

What must the app do, and how well? Two questions decide most of the design. Ask them.

<details>
<summary>Hint</summary>

The first: does the server keep message history, or only hold messages until they are delivered?
A new phone or a web client needs history; end-to-end encryption makes keeping it hard. Ask, and
write down the answer. The second: how fresh must each read be? The sender must see their own
message at once (read-your-writes); "online" can be a few seconds stale (eventual consistency); the
order of a conversation must be the same on every member's screen.

</details>

### 2. Estimates

How many connections are open at peak, how many messages a second, and how many bytes a day?
Which of the three decides the most?

<details>
<summary>Hint</summary>

Most candidates size messages per second and stop. Size the open connections too: they are what
the connection servers are sized for, and a connection costs memory even when it is silent. Then
size storage per day, because it decides the database.

</details>

### 3. API

What does the client send over the open connection, and what does it still call over plain HTTP?

<details>
<summary>Hint</summary>

Over the connection: send a message, receive a message, and the acknowledgements in both
directions. Over HTTP: anything a client asks for once and can cache, such as older history, a
group's members, a push token. And make "send" safe to repeat: a phone on a bad network will send
the same message twice.

</details>

### 4. Data

What are the entities, and what is the hot read? What is the partition key?

<details>
<summary>Hint</summary>

The hot read is "the next messages of this conversation after the last one I have". Put a
conversation's messages together, in order. And ask how you will store "Bob has read up to here"
without writing one row per message per reader.

</details>

### 5. High-level design

Draw five to seven boxes. Alice's phone is connected to one server, Bob's to another. How does
Alice's message reach Bob's server?

<details>
<summary>Hint</summary>

Something must know which server holds Bob's connection. Name that box. And decide the order:
does the message go to Bob first, or to the store first?

</details>

### 6. Deep dive

Bob's phone is off. Alice sends three messages. Walk through what happens until Bob's ticks turn
blue.

<details>
<summary>Hint</summary>

Three parts: what is stored, what wakes the phone, and how the phone knows what it missed. A push
notification is a nudge, not a delivery channel. The phone asks the store for "everything after
the last message I have".

</details>

### 7. Failure modes

A connection server holding 500,000 connections dies. What do those users see, and what is lost?

<details>
<summary>Hint</summary>

If you persisted before you pushed, nothing is lost. The real problem is 500,000 phones
reconnecting in the same second. What spreads them out?

</details>

## Reference design

Open this only after the guided pass.

<details>
<summary>Reference design</summary>

### Requirements

**Functional.**

1. One-to-one and group conversations. Groups are capped; WhatsApp's cap is 1,024 members
   (checked 2026-12-07), so this design uses about a thousand.
2. Messages arrive in real time when the recipient is online, and later when they are not, with a
   push notification to the phone.
3. The sender sees each message as sent, delivered and read.
4. Users see whether a contact is online, or when they were last seen.
5. A user may have several devices, such as a phone and a web client. Each device shows the same
   conversations in the same order.

**Out of scope**, said aloud: media (it goes to object storage and the message carries a link,
lesson 1.9), voice and video calls, stories, search, message editing.

**The history question.** The interviewer said: keep history on the server for now, so a new
device can load it; we will talk about encryption later. That answer is the one deep dive 8
reopens.

**Non-functional.**

- When both users are online, a message arrives within 500 ms at the 99th percentile. Slack reports
  delivering messages around the world in about 500 ms (2023), so the number is realistic.
- Once the sender sees "sent", the message is never lost.
- Every member of a conversation sees its messages in the same order, and never sees one twice.
- The sender sees their own message at once (read-your-writes). Online status may be a few seconds
  stale (eventual consistency).
- Sending is available 99.99% of the time, about 53 minutes of downtime a year.

**Estimates.** These are assumptions, stated before the arithmetic (lesson 0.3).

| Quantity | Assumption | Result |
|----------|------------|--------|
| Users | 500 million daily active users | |
| Messages | 40 sent per user per day | 20 billion a day, about 230,000 a second on average |
| Peak | 3× the average | about 700,000 messages a second |
| Deliveries | about 3 recipient devices per message, counting groups and second devices | about 2 million deliveries a second at peak |
| Open connections | a quarter of daily users online at the peak | about 125 million |
| Connection servers | 500,000 connections each, a conservative figure (WhatsApp reported over 2 million on one server in 2012) | about 250, so 500 with headroom for a failed server's users |
| Storage | 200 bytes per text message with its metadata | 4 TB a day, about 1.5 PB a year before copies |

What do the numbers decide? Three things. Writes are huge and steady, so the store must take
appends cheaply. Discord reported a read:write ratio of about 50/50 on its message store (2017):
chat is not a read-heavy system you can fix with a cache. The open connections, not the messages,
set the number of connection servers. And 1.5 PB a year will not fit on one machine, so the store
must be partitioned.

### Core entities

- **User** — a person, with an id.
- **Device** — one installed app of a user: phone, web client. Messages are delivered to devices,
  not to people.
- **Conversation** — a one-to-one chat or a group, with its members.
- **Message** — belongs to one conversation, has a sender and a position in that conversation.
- **Member cursor** — for each member of a conversation, how far they have received and read.
- **Session** — which connection server holds a device's open connection right now.

### API

Two channels. The open connection carries everything that must arrive in real time; plain HTTP
carries everything a client asks for once.

**Over the WebSocket**, as small JSON frames (shapes shown, not a standard):

```text
client → server   send       { client_msg_id, conversation_id, body }
server → client   ack        { client_msg_id, seq, sent_at }
server → client   message    { conversation_id, seq, sender_id, body, sent_at }
client → server   received   { conversation_id, up_to_seq }
client → server   read       { conversation_id, up_to_seq }
server → client   receipt    { conversation_id, user_id, delivered_up_to, read_up_to }
server → client   presence   { user_id, online, last_seen }
client → server   watch      { user_ids }          # presence for the chat on screen
```

`client_msg_id` is made by the phone. If the connection drops after the send and the phone sends
again, the server sees the same `client_msg_id` in the same conversation and returns the first
`ack` instead of storing a second message. That makes send idempotent (lesson 2.6).

**Over HTTP:**

```text
GET  /conversations?after=<cursor>                     # my conversation list
GET  /conversations/{id}/messages?after_seq=&limit=    # catch up
GET  /conversations/{id}/messages?before_seq=&limit=   # scroll back
POST /conversations            { member_ids }          # new group
POST /conversations/{id}/members { user_id }
PUT  /devices/{id}/push-token  { token, platform }
```

### High-level design

```mermaid
flowchart LR
  subgraph C["Clients"]
    direction TB
    A["Alice's<br/>phone"]
    B["Bob's<br/>phone"]
  end
  subgraph E["Connection tier"]
    direction TB
    CS1["Connection<br/>server 1"]
    CS2["Connection<br/>server 2"]
  end
  subgraph S["Core"]
    direction TB
    MS["Message<br/>service"]
    REG["Session<br/>registry"]
    DB[("Message<br/>store")]
  end
  A <-->|WebSocket| CS1
  B <-->|WebSocket| CS2
  CS1 -->|"1 send"| MS
  MS -->|"2 append"| DB
  MS -->|"3 where is Bob?"| REG
  MS -->|"4 deliver"| CS2
```

A load balancer in front of the connection tier spreads new connections; once a connection is
open, it stays on its server. The connection servers hold sockets and nothing else; they keep no
messages. The message service is stateless and does the work: it stores, it finds the recipient,
it forwards. The numbers on the arrows are the order, and the order is the design: store first,
then deliver.

### Data model

The message store is a wide-column store (lesson 1.6), partitioned by conversation.

| Table | Partition key | Sort key | Other fields |
|-------|---------------|----------|--------------|
| messages | `(conversation_id, bucket)` | `seq` descending | `sender_id`, `client_msg_id`, `body`, `sent_at` |
| members | `conversation_id` | `user_id` | `delivered_up_to`, `read_up_to`, `joined_at` |
| user_conversations | `user_id` | `last_activity` descending | `conversation_id`, `last_seq` |
| devices | `user_id` | `device_id` | `push_token`, `platform` |

The session registry is not in this store. It lives in an in-memory key-value store, keyed by
device, because it changes every time a phone connects and is worthless a minute after a server
dies.

`bucket` is a fixed slice of time, so one busy conversation does not grow a partition without
limit. Discord did exactly this: its key was the channel plus a bucket of about ten days, sized to
keep each partition under 100 MB (2017).

### Deep dives

#### 1. Delivery transport: how does the server reach Bob's phone?

Follow one message. Alice sends "on my way". Bob's app is open. How does it learn about the
message?

1. **Short polling.** Bob's app asks "anything new?" every few seconds. Simple, and works through
   any proxy. But a message waits up to one polling interval, and 125 million clients asking every
   two seconds is about 60 million requests a second, almost all answered "no".
2. **Long polling.** Bob's app asks, and the server holds the request open until a message arrives
   or a timeout passes, then the app asks again. The wait mostly disappears. But each message costs
   a full HTTP request and response with headers, a message that arrives while the app is between
   polls waits for the next request, and proxies cut held requests, so the timeout is kept short;
   the long-polling standard calls 30 seconds the safer value. And every acknowledgement Bob sends
   back is yet another request.
3. **Server-sent events.** One long HTTP response down which the server streams events; the browser
   reconnects by itself. Good for a stream the client only reads, like a live score. But it is one
   way: Bob's "received" and "read" go back as separate requests. And over HTTP/1.1 a browser
   allows only six such connections per site, a limit MDN says the browsers will not fix.
4. **WebSockets.** *(Preferred)* One HTTP request upgrades to a two-way connection over the same
   TCP connection; after that both sides send small frames whenever they like. Message down,
   "received" and "read" up, presence and typing in both directions, all on one connection with
   a few bytes of framing each. Ping and pong frames keep it alive and detect a dead peer.

**Why WebSockets.** Chat traffic goes both ways at the same rate: for every message down, two
acknowledgements come back up. Only a two-way connection carries that without a request per
acknowledgement. The cost is that the server is now stateful: each connection lives on one
machine, which the next deep dive has to deal with. And the browser's WebSocket has no
backpressure, so the server must not flood a slow phone (MDN, 2026). Native apps need no browser API
and may run their own protocol over TCP (WhatsApp's apps keep a long-running connection encrypted
with the Noise protocol framework), but the shape is the same: one long-lived, two-way connection
per device.

> **Say it in the room:** "I'd use one WebSocket per device, because acknowledgements flow up as
> often as messages flow down, and I don't want a request for each."

**Reach for it when** both sides talk often and latency is felt, as in chat and games. **Not when**
updates only flow one way and are rare, like a build status; server-sent events are simpler there.

#### 2. Connection servers: how does a message find Bob's server?

Alice is on connection server 1. Bob is on connection server 2. The message service has Alice's
message. Where does it send it?

1. **Broadcast to every connection server.** Each server checks whether it holds Bob. Fine with
   three servers. With 500, each message is sent 500 times to be used once: 700,000 messages a
   second becomes 350 million internal sends.
2. **Pin each user to a server by hash.** Hash Bob's id to pick his server, and make his phone
   connect there. Then no lookup is needed. But Bob has a phone and a web client, the load
   balancer now has to route by user, and when a server dies its users all move to the same next
   server on the ring.
3. **A session registry.** *(Preferred)* When Bob's device connects, its connection server writes
   `device → server` into an in-memory key-value store, with an expiry a little longer than the
   heartbeat interval. The message service looks up Bob's devices, gets the list of servers, and
   sends the message straight to each. Each connection server refreshes the entry on every
   heartbeat, so a dead server's entries expire on their own.
4. **Pub/sub per user.** Each connection server subscribes to a topic for every device it holds;
   the message service publishes to Bob's topic. The broker does the routing, so there is no
   lookup in your code. But plain pub/sub forgets a message nobody was subscribed to at that
   instant, and it is one more system that must carry every message.

**Why a registry.** It costs one in-memory read per recipient, and it does not have to be perfect.
If the registry says Bob is on server 2 and he has just moved to server 7, the send to server 2
fails, and Bob's phone catches up from the store when it reconnects. That is only safe because of
the order in the high-level design: the message is stored before anyone tries to deliver it. Slack
describes a related shape (2023): channels are spread over channel servers by consistent hashing,
and gateway servers that hold users' connections subscribe to the channels their users are in.

> **Say it in the room:** "Delivery is best effort on top of a stored message. The registry tells
> me where Bob probably is; if it is wrong, Bob catches up from the store."

**Reach for it when** connections are spread over many servers and each message has a few
recipients. **Not when** each message goes to thousands of connections; then have servers
subscribe to the conversation, as Slack does.

#### 3. Offline delivery and push notifications

Bob's phone is in his pocket, the app in the background, and the operating system has closed its
connection. Alice sends three messages.

1. **Store the messages and wait.** When Bob opens the app, it reconnects and catches up. Nothing
   is lost, but Bob does not know he has messages until he happens to open the app.
2. **Push carries the message.** For each message, send a push through Apple's or Google's push
   service with the text inside. Bob sees it at once. But the push services are not a delivery
   channel: Google's states that it does not guarantee order, and on Android it keeps at most 100
   undelivered messages for an offline device before it throws all of them away (checked
   2026-12-07). And with end-to-end encryption the server cannot write the text at all.
3. **Store, nudge, then sync from a cursor.** *(Preferred)* The message is stored, as always. If the
   registry has no live session for Bob's device, a push goes out as a nudge: "new message from
   Alice", or with encryption, an encrypted payload the app decrypts on the phone. When Bob opens
   the app, or when the nudge wakes it, the app reconnects and asks for "every message in my
   conversations after the last `seq` I have". Push can lose, reorder or collapse its nudges; it
   does not matter, because the sync is complete.

**Why sync from a cursor.** The phone knows the last `seq` it holds in each conversation, so its
request is exact and the answer is complete, in order, with no duplicates. Push is reduced to
what it is good at: waking a phone. How long is a message kept for an offline device? WhatsApp
keeps undelivered messages for up to 30 days, then deletes them (privacy policy, effective 2021).

> **Say it in the room:** "Push is a doorbell, not the delivery. The phone always syncs from the
> last sequence number it holds."

**Reach for it when** clients go offline and must catch up exactly. **Not when** a missed update
is harmless and only the latest value matters, like a live score; then send the latest value with
a collapse key and skip the sync.

#### 4. Message storage, IDs and ordering

Alice and Bob both send a message in the same group at the same instant, through different
connection servers. Every member must see the two in the same order. Who decides the order?

1. **The phone's clock.** Each message carries the time the phone says. But phone clocks are
   wrong, sometimes by minutes, and a user can change theirs.
2. **The server's clock.** The message service stamps the time. Better, but 200 servers' clocks
   drift apart by milliseconds, and two messages can share a millisecond. Discord hit this and
   stopped sorting by creation time because two messages can have the same creation time (2017).
3. **A time-ordered ID.** A Snowflake-style ID packs a millisecond timestamp, a machine number and a
   counter into 64 bits (Discord's layout: 42, 10 and 12 bits). It is unique without asking anyone,
   and roughly ordered by time. But two servers' IDs within the same millisecond are ordered by
   machine number, not by what happened first, and the IDs have gaps, so a phone cannot tell
   whether it has missed a message.
4. **A per-conversation sequence number.** *(Preferred)* Each conversation has one owner that hands
   out `seq` 1, 2, 3, and so on: for example, the message service instance that the conversation id
   hashes to, or an atomic increment on the conversation's counter. Alice's message gets 41, Bob's
   gets 42, and every member sees 41 then 42.

**Why a sequence.** It gives one order that every member agrees on, and it has no gaps, so a phone
holding 40 and receiving 42 knows to fetch 41. That is what makes the cursor in deep dive 3
work, and the cursors in deep dive 5. The cost: one conversation's sends go through one owner.
That is fine, because one conversation's rate is limited by how fast people type, even in a group
of a thousand. Conversations are spread over the store by `conversation_id`, and across the system
there are hundreds of millions of them, so the load spreads.

**The store.** A wide-column store such as Cassandra or ScyllaDB fits: appends are cheap, and the
read "messages of conversation X after seq N" is one partition read in sort order. Discord's
message store runs on this shape; it grew from 12 Cassandra nodes in 2017 to 177 in early 2022, then
moved to 72 ScyllaDB nodes (2023). Two lessons from it. Very busy conversations make hot
partitions, which slowed the whole cluster. And deletes leave markers the database must skip on
every read: one channel with millions of deleted messages took 20 seconds to load. Bucketing by
time keeps both in check.

> **Say it in the room:** "Order is per conversation, not global. One owner per conversation hands
> out sequence numbers, so every member sees the same order and a gap means a missed message."

**Reach for it when** order matters inside a group and readers must detect gaps. **Not when**
there is no shared order to agree on; a time-ordered ID is enough to page through one user's
notifications.

#### 5. Delivery states and acknowledgements

Here is the whole life of one message, with every acknowledgement.

```mermaid
sequenceDiagram
  participant A as Alice
  participant S as Server
  participant B as Bob
  A->>S: send (client_msg_id)
  Note over S: store, seq 42
  S->>A: ack seq 42 → one grey tick
  S->>B: message seq 42
  B->>S: received up_to 42
  S->>A: receipt delivered 42 → two grey ticks
  B->>S: read up_to 42
  S->>A: receipt read 42 → two blue ticks
```

"Sent" means the server stored it, not that the phone sent it. WhatsApp uses the same three
states: one grey tick is sent, two grey ticks delivered to any of the recipient's devices, two blue
ticks read; in a group, the ticks turn when every member has received or read.

How do you store the states?

1. **A row per message per recipient.** `(message, user) → state`. Easy to read for one message.
   But it multiplies writes: in a group of 1,000, every message makes 1,000 rows and up to 2,000
   updates.
2. **A cursor per member.** *(Preferred)* Each member's row in `members` holds `delivered_up_to`
   and `read_up_to`. "Bob has read everything up to 42" is one write, however many messages it
   covers.

**Why cursors.** Messages in a conversation are read in order, so one number says everything. A
message is delivered to Bob if its `seq` is at most Bob's `delivered_up_to`. In a group, a message
shows blue when its `seq` is at most the smallest `read_up_to` among the other members; the "info"
screen lists each member's cursors. Phones also batch their acknowledgements: one "read up to 57"
replaces fifteen. The cost is that the model cannot say "read 40 but not 39"; chat does not need it.

> **Say it in the room:** "Receipts are cursors, not rows: one number per member per conversation.
> A message is read when its sequence is below the reader's cursor."

**Reach for it when** items are consumed in order. **Not when** readers pick items out of order,
like emails marked read one at a time; then a per-item flag is the honest model.

#### 6. Group fan-out

Alice sends one message to a group of 300. Who gets a copy, and when?

1. **Fan-out on write to inboxes.** Copy the message into each member's own inbox, 300 writes,
   and each device reads only its inbox. Reads are simple; storage and writes grow with group size,
   and a member's view is 300 separate copies that must agree.
2. **One copy, fan out on delivery.** *(Preferred)* Store the message once in the conversation's
   partition. Then look up the 300 members, find which of their devices are online in the session
   registry, and send to each one's connection server, grouping the sends by server. Offline members
   get a push nudge and sync from their cursor later.

**Why one copy.** Storage stays one write per message, and everyone reads the same row, so they
cannot disagree. The fan-out cost is network sends to online devices, and grouping by server
keeps that to one internal call per connection server, not one per member. Discord learned the
size of this cost: a guild with about 30,000 online users took 900 ms to 2.1 seconds to publish one
event (2017), until it batched sends per server. That is why a group is capped at around a
thousand. A broadcast channel with a million followers is a different product: it needs the
fan-out techniques of capstone C7.

With end-to-end encryption WhatsApp still sends one copy: each sender shares a "sender key" with
every member once, then encrypts each message once, and the server fans out the single ciphertext
to all members (WhatsApp encryption overview, 2026).

> **Say it in the room:** "One stored copy per message; fan-out happens on delivery, to online
> devices only, batched per connection server. Offline members catch up from their cursor."

**Reach for it when** groups are bounded and most members are not online at once. **Not when** one
sender reaches millions; then precompute timelines, as in C7.

#### 7. Presence at scale

Alice opens the app. 200 contacts should see her as online. Should the server tell them all?

1. **Push every change to every contact.** Each time anyone connects or disconnects, send a
   presence event to all their contacts' devices. With 125 million online users, phones dropping
   in and out of coverage, and hundreds of contacts each, presence traffic dwarfs message traffic.
   Discord publishes a user's presence to every connected session in each guild they belong to
   (2017), which is one reason its large guilds fell behind.
2. **Compute it on demand.** *(Preferred)* Each device's heartbeat refreshes a key in a presence
   store with a short expiry, for example 30 seconds. No heartbeat, the key expires, and the user
   is offline; "last seen" is written when it lapses. Nobody is told anything until they look: when
   Bob opens his chat with Alice, his app sends `watch` for Alice, and her presence service sends
   Bob her state now and her changes while he watches.

**Why on demand.** Presence is read by a few people at a time, and only while a chat is on screen.
Pushing it to everyone pays for reads nobody makes. The cost is a small delay: "online" can lag
by up to one heartbeat, which the requirements allowed. Add a short delay before announcing
"offline", so a phone moving between cell towers does not flicker. Slack keeps presence on its own
presence servers, with users hashed across them (2023); the presence store is separate from the
message store because its data lives seconds, not years.

> **Say it in the room:** "Presence is a heartbeat with an expiry, and I only send it to people
> who are looking at that chat."

**Reach for it when** a value changes often and few people watch it. **Not when** everyone must
see every change, like a shared cursor in a document editor (C11).

#### 8. End-to-end encryption: what it means for the server

The interviewer comes back to it: "Now make it end-to-end encrypted, like WhatsApp."

1. **Encryption in transit only.** TLS between phone and server, and encryption on disk (lesson
   1.1). The server can read every message. It can search them, show previews in pushes, scan for
   spam and serve history to any new device. And it can be made to hand them over.
2. **End-to-end encryption with the Signal protocol.** *(Preferred for a WhatsApp-like product,
   because the product promise is that nobody but the chat can read it.)* Only the devices in the
   chat hold the keys; the server moves ciphertext it cannot read.

**What the server still does.** It runs a directory of public keys. Each device uploads an identity
key, a signed key and a batch of one-time keys; when Alice first writes to Bob, the server hands
her Bob's keys, and deletes the one-time key it gave out. That lets Alice start a session while
Bob is offline. Signal's handshake for this is called X3DH; Signal has since extended it with a
post-quantum step (PQXDH, 2023). Every device has its own keys, so for a one-to-one chat the sender
encrypts the message once per device, on both sides of the chat, and the server stores and delivers
each copy; WhatsApp calls this client fan-out and allows up to four linked devices beside the
phone (2021). Groups use sender keys, as in deep dive 6.

**What the server loses.** It cannot read the body, so the `body` column becomes an opaque blob.
Search moves to the phone. A push cannot contain a preview unless the app decrypts it on the
phone. And server-held history stops working for new devices: old messages were encrypted to the
devices that existed then. WhatsApp's answer is to keep messages only until they are delivered,
deleting them from its servers then, or after 30 days if undelivered; a newly linked device gets
recent history as an encrypted bundle from the phone (2021). So the history requirement from the
start of the answer changes: the server keeps an undelivered queue, not an archive.

**What the server still sees.** Who talks to whom, when, how often and from where. The content is
protected; the metadata is not, unless you design for it separately.

> **Say it in the room:** "With end-to-end encryption the server becomes a key directory and a
> mailbox for ciphertext. It still routes, orders and acknowledges; it no longer reads, searches
> or keeps history for new devices."

**Reach for it when** the product promises privacy from the operator. **Not when** the product
needs the server to read messages: enterprise search, compliance archives, moderation of public
groups.

### Final architecture

```mermaid
flowchart LR
  subgraph C["Devices"]
    direction TB
    P["Phones and<br/>web clients"]
  end
  subgraph E["Connection tier"]
    direction TB
    LB["Load<br/>balancer"]
    CS["Connection servers<br/>WebSockets"]
  end
  subgraph S["Services"]
    direction TB
    MS["Message service<br/>seq, fan-out"]
    PR["Presence<br/>service"]
    KD["Key<br/>directory"]
    PN["Push<br/>sender"]
  end
  subgraph D["State"]
    direction TB
    REG[("Session registry<br/>in memory")]
    PS[("Presence store<br/>in memory")]
    DB[("Messages, members<br/>wide-column")]
  end
  P <--> LB --> CS
  CS --> MS
  CS --> PR
  P -->|HTTP| KD
  MS --> DB
  MS --> REG
  MS --> CS
  MS --> PN
  PN -->|"Apple, Google"| P
  PR --> PS
  CS --> REG
```

**Failure modes.**

| What fails | What users see | What limits the damage |
|------------|----------------|------------------------|
| A connection server dies | Its users disconnect for a few seconds | Nothing is lost: messages were stored first. Phones reconnect with random jitter and backoff, so 500,000 do not arrive in one second, and the other servers keep spare capacity for them |
| The session registry is wrong or empty | Delivery falls back to push and sync | The store is the truth; registry entries expire and are rewritten on the next heartbeat |
| A delivery fails after the message is stored | The sender sees one tick longer | The recipient's sync from its cursor fetches the message; the sender's tick moves when `received` arrives |
| The phone resends after a timeout | Nothing | The `client_msg_id` makes send idempotent; the server returns the first `ack` |
| A message service instance dies holding conversations | Sends to those conversations pause briefly | Ownership moves to the next instance, which reads the last `seq` from the store before it hands out the next |
| One very busy group | Slow sends in that group | Group size cap; buckets limit partition size; fan-out batched per server |
| Push services throttle or drop nudges | Notifications arrive late or not at all | Messages wait in the store; the next app open syncs them |

### What each level shows

| Level | The answer shows |
|-------|------------------|
| Mid | WebSockets with a reason, a message store, sent/delivered/read with acknowledgements, and a push for offline users |
| Senior | Persist then push; a session registry with expiry; per-conversation sequence numbers and cursor-based sync; receipts as cursors; presence on demand; the cost of each choice |
| Staff | Sizes the connection tier and the reconnect storm; states the conflict between end-to-end encryption and server history and changes the requirement out loud; names metadata as what encryption does not hide; sets limits (group cap, retention) as product decisions with numbers |

</details>

## Diff

Put your cold attempt beside the reference design. Write down three things the reference has that
your attempt missed, and for each one, why it matters: what would have broken, for whom, and when.
If you found fewer than three, look first at the order of store and deliver, at how a phone knows
it missed a message, and at what the server can no longer do once messages are encrypted.

## Twists

### Twist 1 — now 100×

Messages grow 100×, while users stay the same: bots and businesses join, and the average user now
sends or receives 100 times as many messages. What breaks first?

<details>
<summary>Answer</summary>

Re-run the numbers. Peak messages go from 700,000 to 70 million a second, and storage from 4 TB to
400 TB a day. Connections do not change, because the users are the same, so the connection tier is
not the first limit. The store is: 400 TB a day is about 146 PB a year before copies. Change two
things. First, retention: decide with the product how long bot and business traffic is kept, and
expire it with a time-to-live on the rows, so the store holds months, not years. Second, the hot
conversations: a business chatting with millions of customers has millions of small conversations,
which spreads well, but a bot posting into one huge group is one hot owner and one hot partition.
Rate-limit senders per conversation (lesson 2.10) and keep the group cap. The per-conversation
sequence still holds, because each conversation's rate is still bounded by the cap and the limit.

</details>

### Twist 2 — a region fails

You run in two regions, and one goes dark. Users there reconnect to the other. What happens to
ordering and to messages in flight?

<details>
<summary>Answer</summary>

Phones reconnect to the surviving region; the connection tier there must have room for them, so
it runs with that headroom all the time, and reconnects are spread with jitter. The hard part is
the sequence owner. If the store replicates across regions asynchronously, the surviving region
may not have the last few messages of a conversation, and if it hands out `seq` 43 while the dead
region's 43 is still unreplicated, two messages share a number. Two answers. Either commit each
message to a quorum that spans regions before `ack`, which adds a cross-region round trip to every
send, or give each conversation a home region, accept that its sends pause until failover, and
fence the old owner (lesson 3.5) so it cannot write after the new one starts. Whichever you pick,
the client rule does not change: a message the sender never saw acknowledged is resent with the
same `client_msg_id`, and the server deduplicates it.

</details>

### Twist 3 — the product changes

Product wants message search across all your chats, from any device, and keeps end-to-end
encryption. What do you say?

<details>
<summary>Answer</summary>

Say the conflict plainly: the server cannot index what it cannot read. Then the options. Search on
the device: each device indexes the messages it holds, which is cheap and private, but a new
device only searches what it has. Or an encrypted backup the user unlocks with a key the server
never sees, restored to the new device and indexed there; slower to restore, but the promise
holds. Server-side search means dropping end-to-end encryption for those chats, and that is a
product decision, not an engineering one. Recommend device search and name its limit.

</details>

## Rubric

Score your cold attempt, and later your redo, out of 100. Mastered at 80 or more on two cold
attempts, seven days apart.

| Area | What earns the points | Points |
|------|-----------------------|--------|
| Requirements | One-to-one and groups, delivery states, presence, multiple devices; out of scope named; asks whether the server keeps history; order and no-loss stated as targets | 10 |
| Estimation | Sizes open connections, not only messages a second; peak not average; storage per day; says what each number decides | 10 |
| API | Two-way frames for send, deliver, received, read; idempotent send with a client message id; HTTP for history and setup | 10 |
| Data model | Messages partitioned by conversation with a sort key; per-member cursors; session registry kept out of the message store | 10 |
| High-level design | Connection tier, message service, session registry, store; store before deliver | 15 |
| Deep dive | Two or more of: transport choice, routing, offline sync from a cursor, sequence numbers, receipts as cursors, fan-out, presence, encryption; each with options and a chosen one with its reason | 20 |
| Failure modes | Connection server loss and the reconnect storm; lost delivery recovered by sync; duplicate sends; push unreliability | 10 |
| Trade-offs | Names the cost of each choice: stateful servers, one owner per conversation, presence lag, what encryption removes | 10 |
| Communication | Drives the time budget, says what is skipped, acts on redirects, summarises at the end | 5 |

## Further reading

- [RFC 6455: The WebSocket Protocol](https://www.rfc-editor.org/rfc/rfc6455) — the handshake,
  frames, ping and pong, closing.
- [RFC 6202: Known issues and best practices for long polling and streaming](https://www.rfc-editor.org/rfc/rfc6202)
  — why long polling costs what it costs.
- [MDN: The WebSocket API](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API) and
  [Using server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events).
- [Discord: How Discord stores billions of messages (2017)](https://discord.com/blog/how-discord-stores-billions-of-messages)
  and [trillions of messages (2023)](https://discord.com/blog/how-discord-stores-trillions-of-messages)
  — partitioning by channel and time bucket, hot partitions, tombstones.
- [Discord: How Discord scaled Elixir to 5,000,000 concurrent users (2017)](https://discord.com/blog/how-discord-scaled-elixir-to-5-000-000-concurrent-users)
  — fan-out to large groups and presence.
- [Discord developer docs: Snowflakes](https://docs.discord.com/developers/reference) — a
  time-ordered ID layout.
- [Slack engineering: Real-time messaging (2023)](https://slack.engineering/real-time-messaging/)
  — gateway, channel and presence servers.
- [WhatsApp encryption overview](https://www.whatsapp.com/security/WhatsApp-Security-Whitepaper.pdf)
  — pairwise sessions, client fan-out, sender keys for groups.
- [Meta engineering: How WhatsApp enables multi-device capability (2021)](https://engineering.fb.com/2021/07/14/security/whatsapp-multi-device/).
- [WhatsApp blog: 1 million is so 2011 (2012)](https://blog.whatsapp.com/1-million-is-so-2011) —
  over 2 million connections on one server.
- [WhatsApp privacy policy](https://www.whatsapp.com/legal/privacy-policy) — how long undelivered
  messages are kept.
- [Signal: The X3DH key agreement protocol](https://signal.org/docs/specifications/x3dh/) and
  [PQXDH](https://signal.org/docs/specifications/pqxdh/).
- [Firebase Cloud Messaging: collapsible and non-collapsible messages](https://firebase.google.com/docs/cloud-messaging/customize-messages/collapsible-message-types)
  — what push does and does not promise.
