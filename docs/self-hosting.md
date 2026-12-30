# Run your own Stunt Double

From nothing to a first real visit. You need a computer with Node.js 24.12 or later, Git, and a card for Claude's credit.

## What it costs

| What             | Needed | Price                                                                                                                                   |
| ---------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Fly.io           | Yes    | The [Free plan](https://fly.io/pricing) has room for Home, the template and one Double at a time                                        |
| Claude           | Yes    | Credit bought at the [Claude Console](https://platform.claude.com/settings/billing), from $5. A Claude Pro plan has no credit for this. |
| Deepgram         | No     | The voice of the films. Without it, the visitor's own device reads them out                                                             |
| WorkOS           | No     | Lets people sign in. Free for up to a million active people a month                                                                     |
| AgentMail        | No     | Lets people forward suspicious emails. Free for 3 mailboxes and 100 emails a day                                                        |
| Pinecone, Tigris | No     | Finding old scams faster, and backups every night                                                                                       |
| Box              | No     | Evidence files for a bank or the police. Free with 10 GB on the developer plan                                                          |

You set the most that Claude may cost: $1 for one visit and $4 for one day, unless you change it. Visits to the practice traps go on when the day's money is spent, because they can do without Claude.

## 1. Get the code and try it

```sh
git clone https://github.com/EcstaceeLOR/Stunt-Double.git
cd Stunt-Double
npm install
npm run build && npm run practice
```

This needs no account. When a practice trap works on your computer, go on.

## 2. Connect to Fly.io

1. Make an account at [fly.io](https://fly.io/app/sign-up).
2. [Install the Fly tool](https://fly.io/docs/flyctl/install/) and run `fly auth login`.

The scripts borrow a pass from the Fly tool that ends after 15 minutes. They never ask for a token and never show one.

## 3. Make Home

```sh
npm run fly:home
```

This makes a Sprite called `stunt-double`, puts the last commit on it and prints its address. Only you can open it for now.

## 4. Connect Claude

In the [Fly dashboard](https://fly.io/dashboard), open **Sprites**, then **Connectors**, and add one of these:

- **Claude (linked billing)**: sign in to Claude and approve. There is no key.
- **Anthropic**: paste an API key into Fly's form. It stays with Fly.

Then turn off **Allow all sprites** and allow only the label `stunt-double-home`. This matters: a Double opens pages made by criminals, so it must never reach your account. The next step stops if it could.

## 5. Make the template

```sh
npm run fly:template
```

This installs Chromium on a second Sprite, saves it, then makes a copy and tries to break out of it in more than a dozen ways. The template is only used if all of them fail. It also gives Home two narrow tokens, for copying the template and for looking after Doubles. They last 60 days, and running this again renews them.

## 6. Send the first Double

Open the address from step 3. Try one of the traps, then a real link from your spam folder.

If something is missing, Home says so in its log: `fly sprites services logs -s stunt-double http`.

## 7. Open it to others

```sh
npm run fly:home -- --open
```

Before that, think about:

- **Money.** Put `DAILY_BUDGET_USD=` in `.env` and run `npm run fly:home`. Everyone shares that amount.
- **Privacy.** You are now keeping other people's messages. They are deleted after 30 days, or after `KEEP_DAYS`.
- **Backups.** Run `npm run fly:backup` now and then, or [every night by itself](fly.md#backups).
- **Watching it.** `npm run fly:owner` prints your private link to a page with the queue, the costs and a switch that stops everything.

## Later

[Running on Fly.io](fly.md) has updates, going back to an earlier version, restoring a backup, the voice, and everything the scripts do. To take it all down, delete the Sprites `stunt-double` and `double-template` in the dashboard, and the connectors with them.
