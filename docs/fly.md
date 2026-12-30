# Running on Fly.io

Stunt Double uses three kinds of Sprite, which are small cloud computers from Fly.io.

| Sprite                   | Label               | What it does                                                    |
| ------------------------ | ------------------- | --------------------------------------------------------------- |
| `stunt-double` (Home)    | `stunt-double-home` | Runs the web app, the queue and the agent. Never opens a link.  |
| `double-template`        | `double`            | The clean computer every Double is copied from. Never used.     |
| `double-run-…` (Doubles) | `double`            | Opens one link, then is destroyed. Holds no key and no account. |

## Set up Home

1. [Install the Fly tool](https://fly.io/docs/flyctl/install/) and run `fly auth login`.
2. Run `npm run fly:home`. It creates Home, puts the last commit live and prints the address.
3. Connect Claude, as described below.
4. When you want everyone to be able to open the site, run `npm run fly:home -- --open`.

The script only touches what differs, so running it again is safe. A new version is installed beside the running one. If it does not start, the last version goes back.

## Connect Claude

Claude is reached through a Sprites connector, so its key is never on Home's disk or in its settings. In the Sprites dashboard, open **Connectors** and add one of these:

- **Claude (linked billing)**: sign in to Claude and approve. There is no key at all. The Claude Console account needs credit that was bought. The monthly credit that comes with some Claude plans does not work with this option.
- **Anthropic**: paste an API key into Fly's form. Any credit on the account works.

Either way, turn off **Allow all sprites** and allow only the label `stunt-double-home`, or only names that start with `stunt-double`. Doubles open hostile pages, so they must never reach a connector. The setup script refuses to go on if they could.

## Give the films a voice

This is optional. Without it, films are read out by the voice of the visitor’s own device, if it has one.

Open **Connectors** in the Sprites dashboard, add **Deepgram** and paste a key from [console.deepgram.com](https://console.deepgram.com). Allow only the label `stunt-double-home`, as for Claude. Home finds it by itself.

A film gets its voice the first time someone opens it with the sound on. The clips are kept with the visit and deleted with it, so each film is paid for once. Deepgram gets the lines that are read out and nothing else.

When Home starts, it checks its connections and logs what is missing: `fly sprites services logs -s stunt-double http`.

## Give people an evidence file

This is optional. With it, a person whose link was a scam can have a PDF with every step made, for their bank or the police. It is kept at [Box](https://www.box.com) together with the film, and they get a link that opens without an account. Home locks both before they go there, and throws the key away when the visit is deleted.

The connector can't delete anything, so the locked files of deleted visits stay in the folder "Stunt Double evidence". Nobody can open them. Empty the folder at Box when it gets large, but not while people still use their links.

1. Make a [free developer account](https://developer.box.com/platform/free-developer-plan) at Box.
2. Add the **Box** connector in the Sprites dashboard and approve the access. Turn off "Allow all sprites" and allow the label `stunt-double-home`.

Home finds it within ten minutes and makes a folder called "Stunt Double evidence". Nothing goes there unless somebody asks for it. The folder of a visit is deleted there when the visit is deleted, when its person takes it back, or after 30 days. The PDF is always in English.

## Let people sign in

This is optional. Without it, visits belong to the browser that made them, and nobody misses anything else. With it, people find their visits on every device, and a guest gets 10 visits a day instead of 25.

People sign in on a page of [WorkOS](https://workos.com), with an emailed code, a passkey or Google. It is free for up to a million active people a month.

1. Create an account at WorkOS and open the **AuthKit** settings of its production environment.
2. Under **Redirects**, set the redirect URI to `https://<your address>/signed-in` and the sign-out URI to `https://<your address>/visits`.
3. Put `WORKOS_CLIENT_ID=<the client ID>` in `.env` and run `npm run fly:home`.

The client ID is not a secret. Home needs none, because every sign-in carries a proof of its own (PKCE).

## Let people forward emails

This is optional too. With it, people forward a suspicious email and get the verdict and the film back. It uses [AgentMail](https://agentmail.to), whose free plan has 3 mailboxes and 100 emails a day.

1. Create an account at AgentMail and an API key.
2. Add the **AgentMail** connector in the Sprites dashboard with that key. Turn off "Allow all sprites" and allow the label `stunt-double-home`.
3. Run `npm run fly:home`.

Home makes its mailbox by itself, and the address shows up under "On your phone". A new email wakes Home right away once the site is open to everyone. Until then, Home looks for emails every hour.

The same connector lets people keep watching a scammer. A second Double leaves the address of a new mailbox behind, and what the scammer writes to it shows up with the visit for 7 days. That takes one mailbox for each, so on the free plan two people can do it at a time.

Only people whose mail service proves who they are get an answer. Emails that a machine sent or passed on are thrown away.

## Update it, and go back

```sh
npm run fly:deploy            # put the last commit live, on Home and on the template
npm run fly:home -- --back    # go back to the version before
```

An update is built beside the version that is running. New visits then wait in line while the ones going on end, Home is saved as it is, and the new version takes over. If it doesn't answer within 20 seconds, the last one comes back by itself. If it does, the saved state is deleted, because it holds people's visits.

Going back only changes the code. The database and the films stay as they are, so nothing that happened since the update is lost. Older code can read a newer database, unless a migration says `-- breaks older code` in its first line. Then going back is refused.

**Don't restore a Fly checkpoint of Home to go back.** It replaces the whole disk, with every visit made since.

## Backups

`npm run fly:backup` brings a locked copy of all visits to `data/backups` on your computer, and checks that it opens and is complete. The first time, it makes a key in `data/backup-key.pem`. Keep a copy of that somewhere else, such as a password manager. Home only gets the half that locks, so somebody who breaks into Home can't read older backups.

For a backup every night at 2:30 UTC:

1. Create a bucket and an access key for it at [Tigris](https://console.tigris.dev/). The key needs to read and write objects in that bucket, and nothing else.
2. In the Fly dashboard, open Sprites, Connectors, and add Tigris. Turn off **Allow all sprites** and limit it to the label `stunt-double-home`.
3. Put `BACKUP_BUCKET=<the bucket>` in `.env`, then run `npm run fly:backup` once for the key and `npm run fly:home`.

Fly wakes Home for it. Each copy is read back and compared, and the owner's page says so when one doesn't work. There is one file for each day of the week, so no copy is older than seven days.

To put a backup back:

```sh
npm run fly:restore -- data/backups/<file>.sealed          # says what is in it
npm run fly:restore -- data/backups/<file>.sealed --yes    # does it
```

A damaged backup is refused before anything changes. What was on Home before stays there for a day, in `data/before-restore`. Visits that people deleted after the backup come back, so delete those again if you know of any.

The nightly copy has been tested against a stand-in for Tigris, and not yet against Tigris itself.

## Build the template

Run `npm run fly:template`. It installs Chromium, fonts for common languages and the browser service on `double-template`, and saves its state as a checkpoint named after its version. Run it again after a change to `packages/puppet`, `packages/range` or `packages/shared`. If nothing changed, it does nothing.

The new state is only kept after a copy of it has worked: the script copies it, lets Home open a harmless page on the copy, looks for keys and browsing history that should not be there, and destroys the copy. The template itself never opens a page.

## What a Double can reach

A Double opens pages made by criminals, so it must be no use to them. Fly enforces these limits outside the Double, where nothing on it can change them:

- It can open websites and nothing else. Mail, remote login and every other kind of connection are closed.
- Private and internal addresses are closed, also behind a public name or a redirect.
- It cannot reach Home, over the private network or at its public address. Home can call the browser service on a Double, never the other way round.
- No connector is open to it, so it cannot use Claude or any other account.

Two more layers sit on the Double itself. The browser goes through a proxy that refuses private addresses, and Chromium's own sandbox is on.

`npm run fly:template` tests all of this from inside a real copy, whenever the template or the rules change. If one check fails, the template is not kept, and no Doubles can be made from it.

A site with a broken security certificate does not open on a Double, because Fly checks certificates before the browser does.

## Practice sites

The traps people can try from the first page are built into every Double and served only to its own browser. They are never on the internet, so nobody can use them against anyone. On a practice visit, the browser can reach nothing else. If Claude stops answering, a practice visit carries on by a few simple habits, so there is always something to try.

## One link, one Double

For every link, Home copies the template, waits for the browser service to answer, claims it with a secret that is only used once, makes the visit, and destroys the copy. It is destroyed whether the visit worked, failed, ran out of time or was cancelled.

Fly's Free plan has room for three Sprites, so one Double runs at a time and other links wait in a queue. With a larger plan, raise `DOUBLES_AT_ONCE`.

If Home stops in the middle of a visit, the visit is made again when Home is back, once. When Home starts, and every ten minutes after that, a sweep destroys any Double whose visit is over. It only touches Sprites that have a Double's name and are in Home's database, and logs anything else.

A Sprite falls asleep 30 seconds after the last person leaves, even in the middle of a visit. Home keeps itself awake while there is work.

## Keep an eye on it

Run `npm run fly:owner` and open the link it prints. The owner's page shows how many visits are going on, how many failed because of us, what Claude has cost in the last 24 hours, and the last forty visits. It can also pause all visits. It never shows a message, a link or what was typed.

It asks for attention when:

- visits keep failing,
- a Double is still there long after its visit,
- Claude has used 80% of the day's money, or all of it,
- Claude stops answering,
- the nightly backup didn't work,
- Home's tokens are about to run out.

To hear about it without opening the page, put the address of a Slack or Discord webhook in `.env` as `ALERT_WEBHOOK` and run `npm run fly:home`. `DAILY_BUDGET_USD`, `RUN_BUDGET_USD`, `DOUBLES_AT_ONCE` and `KEEP_DAYS` work the same way.

Each visit leaves one line in the log with its name, how it ended and how long each part took: `fly sprites services logs -s stunt-double http`. Addresses, numbers, email addresses and anything in quotes are taken out of every line before it is written.

## How Home manages Doubles

Home has to copy, stop and destroy other Sprites, and that needs permission from Fly. We tried three ways in December 2026:

| Way                                     | Result                                                                                                                                                                                             |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fly's own API behind a custom connector | Not possible. The gateway refuses: `blocked: base URL targets the Sprites API itself`.                                                                                                             |
| Service grants such as `sprite.fork`    | The grant can be made, but there is no documented way to copy a Sprite from inside another. Creating one is possible, but it can only carry Home's own labels, which would make it look like Home. |
| Narrow tokens                           | Works. This is what we use.                                                                                                                                                                        |

Home gets two tokens. Each lasts 60 days, and neither can make further tokens, run commands, or read connectors. `npm run fly:template` makes them, puts them in a file on Home that only Home's own user can read, and tells Home which saved state of the template to copy. It replaces the tokens when they have less than 14 days left or stop working, so run it again if Doubles ever stop being made.

| Token  | Names it may touch | What it may do                            |
| ------ | ------------------ | ----------------------------------------- |
| Copy   | `double-…`         | Copy the template, and create a Sprite    |
| Manage | `double-run-…`     | Look at, start, stop and destroy a Sprite |

We tested both against real Sprites. Neither can destroy the template, or see Home. Neither can create a Sprite whose name starts with `stunt-double`, which matters because Claude is given out by that name. A limit on names also covers the Sprite being copied, which is why the template's name starts with `double-`.

Fly's `max_sprites` limit is not used. It counts Sprites that were already destroyed, so it would run out.
