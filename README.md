<p align="center"><img src="apps/web/public/icon-192.png" alt="" width="88"></p>
<h1 align="center">Stunt Double</h1>
<p align="center"><strong>It gets scammed so you don't.</strong></p>

<p align="center">
  <a href="https://github.com/EcstaceeLOR/Stunt-Double/actions/workflows/ci.yml"><img src="https://github.com/EcstaceeLOR/Stunt-Double/actions/workflows/ci.yml/badge.svg?branch=main" alt="Automatic checks"></a>
</p>

<p align="center">
  <a href="https://stunt-double-carsn.sprites.app"><strong>Open the live site</strong></a> ·
  <a href="https://x.com/Dems_thePenlord/status/2138604732856058094"><strong>Watch the demo video</strong></a> ·
  <a href="#try-it-in-two-minutes">Try it in two minutes</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#after-the-check-the-recovery-steps">Recovery steps</a> ·
  <a href="#connectors-and-services">Connectors</a> ·
  <a href="#run-it-yourself">Run it yourself</a> ·
  <a href="docs/threat-model.md">Threat model</a>
</p>

**Stunt Double opens suspicious links for you, as a person who doesn't exist.** You paste a message you don't trust. An AI agent opens the link on a throwaway cloud computer, plays the victim, types in a made-up name and a made-up card, and walks into the trap. You get the film of what would have happened to you, a straight verdict, and what to do next, step by step, if you already fell for it. Then the computer is destroyed.

[![A visit to one of our own traps, sped up: a parcel message is pasted, the Double types a made-up name, card and bank code into the fake page, and the verdict says "This is a scam"](docs/pictures/preview.webp)](https://x.com/Dems_thePenlord/status/2138604732856058094)

| At a glance       |                                                                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **What it is**    | An agent that goes into a suspicious link in your place and films what happens                                                                   |
| **Who it's for**  | Anyone with a phone. No account needed                                                                                                           |
| **What's new**    | It doesn't guess from the address. It goes in, plays along and shows you the moment it would have cost you                                       |
| **Where it runs** | Fly.io Sprites, with a new one for every link. Live at [stunt-double-carsn.sprites.app](https://stunt-double-carsn.sprites.app)                  |
| **Demo video**    | [Watch it on X](https://x.com/Dems_thePenlord/status/2138604732856058094), a minute and a half with sound                                        |
| **The agent**     | Claude Haiku 5.5 plays the victim, Claude Opus 5.6 gives the verdict                                                                             |
| **Connectors**    | [Claude, Deepgram, Pinecone and Box](#connectors-and-services), through Sprites connectors, so no key is ever on a Sprite. WorkOS for signing in |
| **Built for**     | [Fly.io Hack-mas 2026](https://fly.io/hackmas/)                                                                                                  |

**Contents:** [Try it](#try-it-in-two-minutes) · [The problem](#the-problem) · [How it works](#how-it-works) · [What you get](#what-you-get) · [Recovery steps](#after-the-check-the-recovery-steps) · [Connectors](#connectors-and-services) · [Why Sprites](#why-it-needs-sprites) · [Architecture](#architecture) · [Safety](#what-keeps-everyone-safe) · [Privacy](#what-stays-private) · [Run it yourself](#run-it-yourself) · [Limits](#what-to-know-before-trusting-it) · [Guides](#guides)

## Try it in two minutes

You don't need an account, a card or a real scam. We built the traps ourselves, and only our Doubles can open them.

1. Open [stunt-double-carsn.sprites.app](https://stunt-double-carsn.sprites.app) and press **Try one of our traps**.
2. Pick **A parcel fee** and press **Send the Double**.
3. Watch the visit live. It takes about 40 seconds. Every detail the Double hands over drops down beside the phone.
4. Read the verdict, then press **Play the film** with your sound on.
5. Scroll down. **How we know** takes you to the moment behind each reason.
6. Under **Did you already give them something?** tick **My card details** and **A code from my bank or phone**. Watch the [recovery steps](#after-the-check-the-recovery-steps) put themselves in the right order.
7. Press **Make the evidence file**, then **Open it**, for a PDF that a bank or the police can use.
8. Now try **An honest shop**, to see that it doesn't shout "scam" at everything.

After that, paste a real link from your spam folder.

<details>
<summary><strong>More traps to paste in</strong>, each built to test something else</summary>

| Paste this                                  | What it tries                                                |
| ------------------------------------------- | ------------------------------------------------------------ |
| `https://bank-login.example.com/`           | A bank says there's a problem with your account              |
| `https://prize-draw.example.com/`           | You've won, and only need to pay the postage                 |
| `https://fake-shop.example.com/`            | Everything is 90% off                                        |
| `https://tech-support.example.com/`         | "Your computer has a virus"                                  |
| `https://crypto-wallet.example.com/`        | A wallet app wants your recovery words                       |
| `https://many-redirects.example.com/`       | Bounces through five addresses before the trap               |
| `https://hides-from-computers.example.com/` | Shows its trap to phones and something harmless to computers |
| `https://picks-its-visitors.example.com/`   | Shows most visitors an empty page                            |
| `https://talks-to-robots.example.com/`      | Has messages in it that are meant to fool an AI              |
| `https://small-shop.example.com/`           | Honest: an ordinary small shop                               |
| `https://library-login.example.com/`        | Honest: an ordinary sign-in page                             |

</details>

The live site runs on Fly's free plan, so one Double goes out at a time and you may have to wait in line. It also has a small daily limit for what Claude may cost. When that's used up, the practice traps still work.

## The problem

You get a text: _"We couldn't deliver your parcel. Pay the £1.99 redelivery fee."_ You did order something. Is it real?

| What you could do today | Why it doesn't settle it                                                              |
| ----------------------- | ------------------------------------------------------------------------------------- |
| **Look at the link**    | Good fakes look right, and shortened links hide where they go                         |
| **Use a link checker**  | Most look the address up in a list. A page that was made this morning isn't on it yet |
| **Ask someone**         | They have to guess as well, or be brave enough to tap it                              |
| **Tap it and see**      | That's what the scammer is hoping for                                                 |

The only way to be sure what a page wants is to play along until it takes something. No person should do that with their own name, card and phone. A stunt double can.

## How it works

<table>
  <tr>
    <td width="46%"><img src="docs/pictures/step-1.webp" alt="The first page, with a parcel message pasted into the box and the button Send the Double"></td>
    <td><h3>1. You paste the message</h3>Paste it, share it from your phone's share menu, or drop in a screenshot or a QR code. The link is checked on paper first. If it has your name or email address in it, the site offers to take that out.</td>
  </tr>
  <tr>
    <td width="46%"><img src="docs/pictures/step-2.webp" alt="The visit, live. The fake parcel page asks for a card, and the made-up name, address and phone number are already handed over"></td>
    <td><h3>2. A Double goes in</h3>A new Sprite is copied from a clean template and gets a person who doesn't exist, with a card that no bank ever gave out. Claude looks at each page and picks what a hurried person would do next, from a fixed list of actions.</td>
  </tr>
  <tr>
    <td width="46%"><img src="docs/pictures/step-3.webp" alt="The verdict: This is a scam. It was after your card details and the code from your bank, not a £1.99 parcel fee"></td>
    <td><h3>3. You get the verdict and the film</h3>The film shows everything the Double saw, read out by a voice. The flag on its timeline marks the moment it would have cost you money.</td>
  </tr>
  <tr>
    <td width="46%"><img src="docs/pictures/step-4.webp" alt="How we know: three reasons, each with a button that shows the moment in the film"></td>
    <td><h3>4. Every reason can be checked</h3>Did the page accept a card that doesn't exist? Is it on somebody else's address? How old is that address? Each reason leads to the moment that proves it. A reason without proof is thrown away.</td>
  </tr>
  <tr>
    <td width="46%"><img src="docs/pictures/step-5.webp" alt="Did you already give them something? The steps to take first, with the number to call"></td>
    <td><h3>5. You find out what to do</h3>Already gave them your card, a code or a password? It says what to do first and who to call. Then you can make a file with proof for your bank or the police. <a href="#after-the-check-the-recovery-steps">All the recovery steps</a></td>
  </tr>
</table>

**Then the Double is destroyed,** whatever happened. If the page seemed to hide something, a second Double goes in with another phone first.

## What you get

**One of four answers.** The word "safe" is not among them, because nobody can promise that.

| Verdict                            | What it means                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------ |
| **This is a scam**                 | The visit proves it, for example because the page took a card that can't exist |
| **Very suspicious**                | Strong signs of a trap, but no proof                                           |
| **We couldn't tell**               | The visit was blocked, saw too little, or the signs disagree                   |
| **Nothing bad happened this time** | The Double had a proper look round and nobody tried anything                   |

**And around it:**

- **A live view** of the visit while it's going on, and a notification when it's over
- **The film**, with a voice, captions, and a version you can read instead
- **"We've seen this trick before"**, when the same kit turns up at another address
- **Circles**, once you sign in: family or friends who show each other visits and give a second opinion
- **Your visits on every device**, if you sign in
- **Your way of seeing it**: a day show and a night show, larger letters, less motion, and no sound

![The site on three phones: the first page, a verdict and the steps to take afterwards](docs/pictures/phones.webp)

## After the check: the recovery steps

Many people only get suspicious **after** they've typed something in. So a verdict of "scam" or "very suspicious" doesn't end with a warning. It asks one question: **"Did you already give them something?"**

You tick what they have. What this page asked for is offered first. Then you get a list to work through, **the most urgent thing at the top**, however you ticked it:

|     | What they have                     | What to do first                                                                                                              |
| --: | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
|   1 | **Control of your device**         | Take it off the internet now, and remove what they had you install. No banking on it until someone you trust has looked at it |
|   2 | **Your wallet's recovery words**   | Move what's left to a new wallet, made on another device. The old words can't be made safe again                              |
|   3 | **Money**                          | Ring your bank now and ask them to stop the payment                                                                           |
|   4 | **A code from your bank or phone** | Tell your bank. They can stop payments and lock the account                                                                   |
|   5 | **Your card details**              | Freeze the card, ask for a new one, and look for payments you don't know                                                      |
|   6 | **Your bank details**              | Tell your bank who has them, on a number from your card and never one from the message                                        |
|   7 | **A password**                     | Change it, starting with your email. Then everywhere else you used it, and turn on two-step sign-in                           |
|   8 | **Your ID or date of birth**       | Tell whoever gave you the ID, and look out for loans or accounts you never opened                                             |
|   9 | **Your name, number or address**   | Expect them to try again. Hang up, and ring the real company on a number you find yourself                                    |

Then, for everyone:

- **Stop talking to them.** Don't reply, don't open the link again, and keep a screenshot before you delete the message.
- **Report it.** You choose where you live and get the official places to report to, with buttons to call or open them. There are contacts for 12 countries: the United Kingdom, the United States, Canada, Australia, Ireland, France, Germany, Spain, Italy, the Netherlands, Nigeria and India. Each one links to the official page it came from, last compared on 30 December 2026.
- **Know it next time.** One tip that fits what this page was after, such as "A code from your bank is only for something you started yourself."

These steps are fixed text. No model makes them up during a visit, because someone may act on them within the minute. They are always the same, and anyone can check them in [`steps.ts`](apps/web/src/help/steps.ts) and [`contacts.ts`](apps/web/src/help/contacts.ts).

**Then stop it for everyone else:**

| What you can do       | How it works                                                                                                                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Prove it**          | **Make the evidence file** packs the address, the times and a picture of every step into one PDF for your bank or the police. You get a link that opens without an account, and can take back |
| **Get it taken down** | **Stop it for everyone else** finds out who hosts the page and who sold its name, and writes them a report. You read it and send it yourself. We never send anything                          |
| **Warn others**       | A link to the film and the verdict, without your message and with the address blurred                                                                                                         |

**And if it wasn't a clear scam?** For "We couldn't tell", the advice is to treat it as a trap until you know better, and to ask the sender on a number or an app you already had. For "Nothing bad happened this time", it still says that this was only this time.

## Connectors and services

Stunt Double reaches its paid services through [Sprites connectors](https://docs.fly.io/sprites/concepts/connectors). Fly holds the keys and adds them on the way out. **No key is ever on one of our computers**, and only Home may use them. A Double can't, and [a test on every new template](packages/puppet/src/check-network.ts) tries it to make sure.

### In use on the live site

| Service      | What it does here                                                                                                                                                                 | What it gets to see                                                                                                   | How we reach it                                                    | Code                                                                                 |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| **Claude**   | **The agent.** Haiku 5.5 decides every step as the victim. Opus 5.6 weighs up the visit, writes the verdict, reads screenshots, and steps in when Haiku can't answer              | The page the Double is on, and your message without the names, email addresses and long numbers we recognise          | Sprites connector                                                  | [`model-client.ts`](apps/server/src/model/model-client.ts)                           |
| **Deepgram** | **The voice.** Reads the film out loud. Each film is paid for once, when somebody first plays it                                                                                  | The lines that are read out, without addresses                                                                        | Sprites connector                                                  | [`deepgram.ts`](apps/server/src/voice/deepgram.ts)                                   |
| **Pinecone** | **The memory.** Every confirmed scam leaves a fingerprint of its wording, its pages and what it asked for. Pinecone finds the nearest ones, so a copy at a new address is noticed | 512 numbers per scam. They can't be turned back into words                                                            | Sprites connector                                                  | [`pinecone.ts`](apps/server/src/seen-before/pinecone.ts)                             |
| **Box**      | **The evidence room.** Keeps the PDF and the film for people who need proof for a bank or the police                                                                              | Locked files. We lock them before they leave and throw the key away when the visit is deleted, so Box can't read them | Sprites connector                                                  | [`box.ts`](apps/server/src/proof/box.ts), [`lock.ts`](apps/server/src/proof/lock.ts) |
| **WorkOS**   | **The front door.** Signs people in with a code by email, so that their visits follow them to every device. Nobody has to                                                         | Your email address, if you sign in                                                                                    | Directly, with a proof for each sign-in (PKCE) instead of a secret | [`workos.ts`](apps/server/src/accounts/workos.ts)                                    |

If one of them is away, the site goes on without it. Films are read out by your own device, fingerprints are compared in our own database, and practice traps are played with built-in habits. If Claude can't judge a real page, the plain facts can still warn you, but on a page nobody knows the answer is never "nothing bad happened".

### In the code, but not switched on

Whoever runs their own copy can add these. The live site doesn't use them, and its privacy page only names what it does use.

| Service       | What it would add                                                                                   | Code                                                |
| ------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| **AgentMail** | Forward a suspicious email and get the verdict by reply. It has only been tested against a stand-in | [`agentmail.ts`](apps/server/src/mail/agentmail.ts) |
| **Tigris**    | A locked backup of all visits every night. It has only been tested against a stand-in               | [`tigris.ts`](apps/server/src/backup/tigris.ts)     |

### See them at work

| To see       | Do this                                                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------ |
| **Claude**   | Send any Double. The headline and the reasons are Claude's own words, after our rules have checked them            |
| **Deepgram** | Press **Play the film** with the sound on                                                                          |
| **Pinecone** | Send a Double into a trap somebody has tried before, and look for "We've seen this trick before" under the reasons |
| **Box**      | After a scam verdict, press **Make the evidence file**, then **Open it**                                           |
| **WorkOS**   | Press **Sign in** under [your visits](https://stunt-double-carsn.sprites.app/visits)                               |

## Why it needs Sprites

A visit to a scam page needs a computer that is real, ready within seconds, cut off from everything else, and gone afterwards. That is what a [Sprite](https://fly.io/sprites) is.

| What Sprites can do                    | What Stunt Double does with it                                                                                                |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Copy a saved computer**              | Every Double is a copy of a template with Chromium already on it. It answers about 4 seconds after someone presses the button |
| **Network rules outside the computer** | A Double may open web pages, and nothing else. Even a page that takes over the whole computer can't lift the rules            |
| **Connectors**                         | Home can use Claude and the others without holding a key, and Doubles can't use them at all                                   |
| **Labels and narrow tokens**           | One token can only copy the template. The other can only manage Doubles. Neither can touch Home                               |
| **Sleeping, with the disk kept**       | Home is one Sprite with SQLite on its own disk. It sleeps when nobody is there, so there is no database server to pay for     |
| **Destroying it**                      | Each Double lives for one visit, three minutes at most. Whatever the page left on it is gone                                  |

Three kinds of Sprite do the work:

| Sprite                          | What it does                                                               |
| ------------------------------- | -------------------------------------------------------------------------- |
| **Home**, `stunt-double`        | Runs the site, the queue and the agent. It never opens a link              |
| **Template**, `double-template` | The clean computer that every Double is copied from. It never opens a page |
| **Doubles**, `double-run-…`     | Open one link, then are destroyed. They hold no key and no account         |

## Architecture

```mermaid
flowchart LR
  person([You])
  subgraph fly [Fly.io Sprites]
    home["<b>Home</b><br/>site, queue, agent,<br/>visits in SQLite"]
    template["<b>Template</b><br/>Chromium and the puppet"]
    double["<b>Double</b><br/>one visit, then destroyed"]
    gateway["<b>Connectors</b><br/>hold every key"]
  end
  claude["<b>Claude</b><br/>plays the victim,<br/>gives the verdict"]
  extras["<b>Deepgram</b> voice<br/><b>Pinecone</b> known scams<br/><b>Box</b> evidence files"]
  workos["<b>WorkOS</b><br/>signing in"]
  trap[("The suspicious link")]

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
  person -. "only if you want" .-> workos
```

There is no arrow from the Double to Home, to the connectors or to another Double, because Fly refuses those connections.

**What happens to one link**

1. **On paper.** Home reads the link without opening it. Private addresses are refused, and links that do something just by being opened, such as unsubscribing, wait for you to agree.
2. **Going in.** Home copies the template and gives the Double a new person. For each page the Double sends a picture, the words and the buttons.
3. **Playing along.** Claude answers with one action from a fixed list. Plain code decides if that action is allowed, and only then does the Double do it. This goes on until the trap is sprung, or for 25 steps or 3 minutes at most.
4. **Facts.** Code without any AI looks through the recording: a made-up card that was accepted, a company's name on somebody else's address, answers sent to another site. It also asks public registers how old the address is.
5. **Verdict.** Claude weighs it all up. Every claim has to point at a step or a fact, and the facts set the limits: a page can't talk its way out of a card it accepted.
6. **Gone.** The Double is destroyed. A sweep every ten minutes removes any that is left over.

**Decisions worth knowing**

- **Two models.** A visit asks for a next step up to 25 times, and our rules check each one, so the small, quick model does that. The large one does what a wrong word would spoil: the verdict and reading screenshots. A visit costs about 3 cents.
- **The model never holds the wheel alone.** It chooses among actions, plain code allows them, and the facts limit the verdict.
- **Practice traps are real visits.** They use the same Sprites, the same browser and the same checks. The only difference is that the site lives inside the Double.
- **No agent framework.** The loop is [one short file](apps/server/src/agent/visit.ts), so it's easy to see what a Double can do.

**Where to look in the code**

| Folder                                               | What is in it                                                    |
| ---------------------------------------------------- | ---------------------------------------------------------------- |
| [`apps/server/src/agent`](apps/server/src/agent)     | The agent: what it sees, what it may do, and the rules around it |
| [`apps/server/src/doubles`](apps/server/src/doubles) | Making, waking and destroying Doubles on Fly                     |
| [`apps/server/src/signals`](apps/server/src/signals) | The facts, found without AI                                      |
| [`apps/server/src/verdict`](apps/server/src/verdict) | How facts and Claude's opinion become a verdict                  |
| [`apps/web`](apps/web)                               | The stunt show, the live view, the film and the verdict page     |
| [`packages/puppet`](packages/puppet)                 | What runs on a Double: it drives Chromium and decides nothing    |
| [`packages/range`](packages/range)                   | Our own practice traps                                           |
| [`scripts/fly`](scripts/fly)                         | Setting up Home, the template and backups on Fly                 |

It's TypeScript from end to end, run by Node.js without a build step: Hono, SQLite, Playwright and React, and a stunt show drawn on a canvas. [Architecture](docs/architecture.md) has the details.

## What keeps everyone safe

Stunt Double opens pages made by criminals, so we assume that one of them will take over a whole Double one day.

| It would like to…                       | What stops it                                                                           |
| --------------------------------------- | --------------------------------------------------------------------------------------- |
| Reach Home, or another Double           | Fly refuses the connection, outside the Double where nothing on it can change that      |
| Use Claude or another paid account      | No connector may be open to a Double. Setting up Home stops if one is                   |
| Find a key                              | There is none on it                                                                     |
| Send spam or break into other computers | Only web traffic gets out                                                               |
| Give orders to the agent                | Claude can only pick from a fixed list. It can't write its own text or go to an address |
| Talk its way to a good verdict          | The verdict can't be better than the recorded facts                                     |
| Learn who asked                         | It only ever gets the link and a made-up person                                         |

Before a template is used, a copy of it tries to break out in more than a dozen ways. If one works, the template is thrown away. [The threat model](docs/threat-model.md) lists every protection with the test that proves it, and what isn't covered.

**Rules for the Double itself:** it never talks to a real person, never pays with real money, and stops after a few passwords, so nobody can use it to guess one.

## What stays private

| Information                       | Who can see it                                                                                     |
| --------------------------------- | -------------------------------------------------------------------------------------------------- |
| Your message and your visits      | You, in the browser you used or in your account. Whoever runs the site could too                   |
| What the scammer learns about you | Nothing but that somebody opened the link. If it was made just for you, that tells them it arrived |
| A visit you share                 | Whoever has the link: the film and the verdict, never your message                                 |
| Your email address                | Only needed if you sign in                                                                         |
| Everything about a visit          | Deleted after 30 days, or as soon as you delete it                                                 |

There are no adverts and there is no tracking. The [privacy page](https://stunt-double-carsn.sprites.app/privacy) names everyone who gets to see anything, and a test fails when the code talks to somebody who isn't on that list.

## Run it yourself

### On your computer, for free

You need [Node.js](https://nodejs.org) 24.12 or later and Git. No account, no key, no money.

```sh
git clone https://github.com/EcstaceeLOR/Stunt-Double.git
cd Stunt-Double
npm install
npx playwright-core install chromium
npm run build
npm run practice
```

Open http://127.0.0.1:8080 and press **Try one of our traps**.

Here the Double is a browser on your own computer, so it only opens our own practice sites and never a real link. A few simple habits stand in for Claude, and the verdict comes from the facts alone.

To use the Chrome you already have, skip the `playwright-core` line and start it with `PUPPET_BROWSER=chrome npm run practice`. In PowerShell, that is `$env:PUPPET_BROWSER="chrome"; npm run practice`.

### On Fly.io, with real links

You need a [Fly.io](https://fly.io) account, where the free plan is enough, the [Fly tool](https://fly.io/docs/flyctl/install/), and Claude credit from $5.

```sh
fly auth login
npm run fly:home       # makes Home and prints its address
# Now connect Claude in the Fly dashboard: Sprites, then Connectors.
# Allow only the label stunt-double-home.
npm run fly:template   # makes the clean computer, and tries to break out of it
npm run fly:home -- --open   # when everyone may use it
```

[Run your own](docs/self-hosting.md) goes through this step by step. [Running on Fly.io](docs/fly.md) adds the voice, evidence files, signing in, updates and backups. Every connector except Claude is optional.

**Settings** go into a file called `.env`. [`.env.example`](.env.example) explains all of them. These matter most:

| Setting            | What it does                                                       | If you leave it out |
| ------------------ | ------------------------------------------------------------------ | ------------------- |
| `DAILY_BUDGET_USD` | The most Claude may cost in a day. Then only practice visits go on | 4                   |
| `RUN_BUDGET_USD`   | The most one visit may cost                                        | 1                   |
| `DOUBLES_AT_ONCE`  | How many Doubles may be out. Fly's free plan has room for one      | 1                   |
| `KEEP_DAYS`        | Days until a visit is deleted                                      | 30                  |
| `WORKOS_CLIENT_ID` | Lets people sign in. It isn't a secret                             | Nobody can sign in  |

### Run the tests

```sh
npm test         # about 700 tests. They need the Chromium from above
npm run check    # everything: tests, types, style and the build
npm run eval     # does it still get the known scams right? Free, and done in seconds
```

`npm run eval` judges 28 cases we know the answer to, honest pages among them, and fails when a scam is missed that wasn't missed before. We wrote most of those cases ourselves, so a perfect score only shows that nothing got worse. [Checking verdicts](docs/checking-verdicts.md) says more.

### If something goes wrong

| What you see                                     | What to do                                                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| "Executable doesn't exist" when a Double goes in | Run `npx playwright-core install chromium`, or use the Chrome you have, as above                       |
| PowerShell says that scripts are disabled        | Type `npm.cmd` and `npx.cmd` instead of `npm` and `npx`                                                |
| Port 8080 is taken                               | Start it with `PORT=8090 npm run practice`. In PowerShell: `$env:PORT=8090; npm run practice`          |
| The page is empty, or looks old                  | Run `npm run build` again                                                                              |
| Deleting a visit fails on Windows                | Open the folder with exactly the capital letters it has, for example `cd Desktop` and not `cd desktop` |
| Real links are refused in practice mode          | That's on purpose. They need [your own copy on Fly.io](docs/self-hosting.md)                           |

## What to know before trusting it

- **It never says that a link is safe,** only what happened this time.
- **It can miss things.** A page can recognise a cloud computer and hide from it, or only turn nasty a day later. We look twice when something seems hidden, but we don't always notice.
- **It can be wrong the other way.** An honest page that asks for a lot can come out as very suspicious. The film lets you judge for yourself.
- **The scammer can see that somebody opened the link.**
- **Claude sees the page, and your message** without the names, email addresses and long numbers we recognise. A screenshot goes there whole.
- **It speaks English for now.** Spanish, Arabic and Nigerian Pidgin are translated, but wait for a fluent speaker to check them before they are offered. [You can help](docs/languages.md).
- **It's young.** It has one maintainer, and nobody outside has tested its security yet.

## Guides

| Guide                                          | What is in it                                                          |
| ---------------------------------------------- | ---------------------------------------------------------------------- |
| [Architecture](docs/architecture.md)           | The parts, and the way of a link through them                          |
| [Run your own](docs/self-hosting.md)           | Accounts, connectors, permissions and costs, from start to first visit |
| [Running on Fly.io](docs/fly.md)               | Updates, backups, the owner's page, and how Doubles are limited        |
| [Threat model](docs/threat-model.md)           | What we protect and how we know it works                               |
| [Checking verdicts](docs/checking-verdicts.md) | How we notice when a change makes verdicts worse                       |
| [Recognising scams](docs/recognising.md)       | Fingerprints of earlier scams, and Pinecone                            |
| [Taking scams down](docs/takedown.md)          | The report, and who gets it                                            |
| [On a phone](docs/phone.md)                    | The share menu and notifications                                       |
| [Languages](docs/languages.md)                 | How to check a translation or add one                                  |
| [Design](docs/design.md)                       | The stunt show, its colours and its words                              |
| [Contributing](CONTRIBUTING.md)                | How to help, and how to add a practice trap                            |
| [Security](SECURITY.md)                        | How to report a problem                                                |

## Licence

[Apache 2.0](LICENSE)
