# Architecture

Stunt Double has one computer that stays and many that don't. The one that stays never opens a link. The ones that open links never stay.

```mermaid
flowchart LR
  person([Person])
  subgraph fly [Fly.io Sprites]
    home["<b>Home</b><br/>web app, queue, agent,<br/>visits in SQLite"]
    template["<b>Template</b><br/>Chromium and the puppet,<br/>saved and never used"]
    double["<b>Double</b><br/>one visit, then destroyed"]
    gateway["<b>Connectors</b><br/>hold every key"]
  end
  claude[Claude]
  extras["Deepgram, Pinecone, Tigris,<br/>AgentMail, Box (optional)"]
  trap[("The link")]

  person -- "message" --> home
  home -- "live view, film, verdict" --> person
  home -- "copies" --> template
  template -. "becomes" .-> double
  home -- "what to do next" --> double
  double -- "pictures, words, video" --> home
  double -- "web only" --> trap
  home --> gateway
  gateway --> claude
  gateway --> extras
```

There is no arrow from the Double to Home, the connectors or another Double, because Fly refuses those connections. [The threat model](threat-model.md) lists each one with its test.

## The parts

| Folder            | Runs on              | What it does                                                                |
| ----------------- | -------------------- | --------------------------------------------------------------------------- |
| `apps/web`        | The person's browser | The stunt show, the live view, the film and the verdict                     |
| `apps/server`     | Home                 | The API, the queue, the agent's decisions, the checks and the verdict       |
| `packages/puppet` | A Double             | Drives Chromium: looks at the page, taps, types, films. It decides nothing. |
| `packages/range`  | A Double, and tests  | Our own practice traps                                                      |
| `packages/shared` | Everywhere           | Types and rules that both sides have to agree on                            |
| `scripts`         | Your computer        | Setting up Fly, practice mode, checking verdicts, pictures of every page    |

## The way of a link

```mermaid
sequenceDiagram
  actor P as Person
  participant H as Home
  participant C as Claude
  participant D as Double
  P->>H: pastes a message
  H->>H: checks the link on paper, finds what looks odd
  H->>D: copies the template, waits until it answers, claims it with a new secret
  loop until the trap is sprung, or 25 steps, or 3 minutes
    D->>H: picture, words and buttons of the page
    H->>C: what would this person do?
    C->>H: one action from a fixed list
    H->>H: do our own rules allow that?
    H->>D: do it
    H->>P: live view
  end
  D->>H: the video
  H->>D: destroys it
  H->>H: looks for facts, asks public registers
  H->>C: weigh this up
  H->>P: verdict, film, what to do next
```

1. **Checking the link** (`links/`). Nothing is opened. Links to private addresses are refused. Links that could do something just by being opened, such as unsubscribing, wait for the person to agree. Details about the person in the link can be taken out.
2. **The queue** (`runs/`). Visits go one after another, or as many at once as the Fly plan has room for. If Home restarts in the middle, the visit is made again, once.
3. **Going in** (`doubles/`, `agent/`). Each visit gets a new person (`personas/`): a name, an address, a card that passes the usual check and that no bank gave out. Claude answers with an action and the number of a button or field, never with text of its own. `agent/rules.ts` decides whether that is allowed.
4. **The facts** (`signals/`). Plain code reads the recording and looks for things that need no judgement: a made-up card that was accepted, a company's name on somebody else's address, answers sent to another site. Each fact names the step where it was seen.
5. **The verdict** (`verdict/`). Claude writes it from the recording and the facts. Every claim must point at a step or a fact, and claims without one are thrown away. `rules.ts` keeps the outcome within what the facts allow. If Claude is away, the facts alone make a plainer verdict. It can still warn, but on a page nobody knows it never says that nothing bad happened.
6. **Afterwards.** The voice of the film is made when somebody first plays it (`voice/`). A confirmed scam leaves a fingerprint (`seen-before/`) and can be reported (`takedown/`).

## Accounts

A visit belongs to a browser, known by a random number in its cookie, or to an account. When somebody signs in (`accounts/`), whatever their browser did before moves into the account. WorkOS checks who they are, and Home keeps its own session, so that signing out counts at once.

Accounts also make circles possible (`circles/`): a few people who show each other visits, and ask for a second opinion. A circle only ever holds a pointer to a visit. What the others get is made fresh each time by the same code that blurs share links, so deleting a visit or leaving takes it away at once.

## Forwarded emails

An email that arrives at AgentMail knocks on `POST /api/mail`. The knock says nothing and is not believed: the mailroom (`mail/`) goes and reads the mailbox itself. `reading.ts` decides who may get an answer and finds the likeliest trap among the links. The visit is an ordinary one that belongs to a code made from the sender's address, or to their account. The email stays in the mailbox until it is answered, so a restart loses nothing, and is deleted right after.

## Watching a scammer

When a scam wanted an email address, a second visit can leave one that works (`mail/follow-ups.ts`). The mailbox is made before that visit, because the made-up person is named after it. Every hour, or when an email knocks, Home moves what came into the case and deletes it from the mailbox. It never answers, never opens a link or a file, and shows both as plain words. Whatever Home finds at AgentMail that nobody watches is deleted, so a crash leaves no mailbox behind.

## Languages

The English texts are the keys, and each other language is one file in `packages/shared/texts/`. Pages, films and verdicts are translated when somebody looks at them. [Languages](languages.md) explains how, and how to add one.

## What is kept

Everything is in one SQLite database and one folder of pictures and videos, both on Home's disk. Files are named after their content, so the same picture is stored once. Everything about a visit is deleted after 30 days, or as soon as its owner wants.

`store/migrations` holds the shape of the database, one file for each change. They are never edited once they are on `main`.

## Decisions worth knowing

- **The model never holds the wheel alone.** It chooses among actions, plain code says which are allowed, and the facts limit the verdict.
- **Two models.** Claude Haiku decides each step, because a visit asks that up to 25 times and our rules check every answer. Claude Opus writes the verdict and reads screenshots, where one wrong word or letter does harm. Opus also takes over a step that Haiku declines or gets wrong in form (`model/model-client.ts`).
- **Practice traps are real visits.** They go through the same copying, the same Chromium and the same checks. The only difference is that the site lives inside the Double.
- **No agent framework.** The loop is about 200 lines in `agent/visit.ts`, so it's easy to see what a Double can do.
- **SQLite on a Sprite's disk.** A Sprite sleeps when nobody is there and wakes with its files, so there is no database server to pay for.
