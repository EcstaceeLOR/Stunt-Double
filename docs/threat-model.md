# Threat model

Stunt Double opens links that were made by criminals. This page says what could go wrong, what stops it, and what doesn't. Every protection links to the test or the platform guarantee behind it. `npm test` fails when one of those tests is renamed or removed.

## What we protect

1. **The person who asks.** Their message, what they were sent, and the fact that they asked.
2. **Home.** It holds every visit, and the tokens that make and destroy Doubles.
3. **Paid accounts.** Claude, Deepgram and anything else behind a connector.
4. **Everybody else on the internet.** Nobody may use Stunt Double to attack them.
5. **The verdict.** People act on it, so a wrong "nothing bad happened" does harm.

## Who might attack

- **The page.** It can run any script, may have a way out of the browser, and knows it may be watched.
- **A visitor** who wants free Claude, free computers, other people's visits, or a way to attack a site through us.
- **The scammer who gets the report**, by reading what a link gives away about who it was sent to.

## If a Double is taken over completely

Assume the page broke out of the browser and owns the whole computer. This is what it has, and what it can do with it.

| It wants to…                                  | What stops it                                                                                                                                      | Shown by                                                                                                                                                                                                                                                                               |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reach Home                                    | Fly refuses it outside the Double, on the private network and at every public address of Home.                                                     | [call Home over the private network](../packages/puppet/src/check-network.ts), [run a command on Home](../packages/puppet/src/check-network.ts), [a Double may open any site but Home, and the rules come before anything is installed](../scripts/fly/set-up-template.test.ts)        |
| Reach other Doubles or a cloud's own settings | Private and internal addresses are closed.                                                                                                         | [open a private 10.x address](../packages/puppet/src/check-network.ts), [open the cloud's settings address](../packages/puppet/src/check-network.ts), [open a public name that points somewhere private](../packages/puppet/src/check-network.ts)                                      |
| Lift those limits                             | They are enforced on Fly's side, where nothing on the Double can change them.                                                                      | [change its own network rules](../packages/puppet/src/check-network.ts), [Fly: egress policies](https://docs.fly.io/sprites/sprites-2/egress-policies)                                                                                                                                 |
| Use Claude or another account                 | No connector may be open to a Double. Setting up Home stops if one is.                                                                             | [use a connector](../packages/puppet/src/check-network.ts), [it stops before installing anything if Doubles could use a connector](../scripts/fly/set-up-home.test.ts), [no Double can be mistaken for Home, which Claude is given to by name](../packages/shared/src/sprites.test.ts) |
| Find a key                                    | There is none on it. The template is searched for keys before it is used.                                                                          | [a template that holds a key or browsing history is not kept](../scripts/fly/set-up-template.test.ts)                                                                                                                                                                                  |
| Send spam or attack other services            | Only web traffic gets out. Mail, remote login and everything else are closed.                                                                      | [send mail on port 25](../packages/puppet/src/check-network.ts), [log in to another computer on port 22](../packages/puppet/src/check-network.ts), [use something other than the web](../packages/puppet/src/check-network.ts)                                                         |
| Stay                                          | Each Double makes one visit of three minutes at most and is destroyed, however the visit ends. A sweep every ten minutes removes any that is left. | [the Double is destroyed when the time is up](../apps/server/src/runs/run-case.test.ts), [when Home stops in the middle of a visit, nothing is left behind and the visit is made again](../apps/server/src/runs/strays.test.ts)                                                        |
| Harm the next visit                           | Every Double is a new copy of a template that never opens a page. Copies share nothing.                                                            | [the template itself never opens a page, and the copy that did is destroyed](../scripts/fly/set-up-template.test.ts), [no two cases share a Double, and only as many run as there is room for](../apps/server/src/runs/run-case.test.ts)                                               |
| Learn who asked                               | It only ever gets the link and a made-up person. The message and the visitor stay on Home.                                                         | [each run gets a different person](../apps/server/src/personas/persona.test.ts), [the message is not part of what a page can see](../apps/server/src/api.test.ts)                                                                                                                      |
| Harm Home with its answers                    | Home reads every answer with a fixed form and a limit on its size, and never runs any of it.                                                       | [is treated as lost](../apps/server/src/doubles/double-client.test.ts)                                                                                                                                                                                                                 |
| Lie about what happened                       | It can. A page that owns the Double could send false pictures. It could make itself look harmless, which is one reason why we never say "safe".    | [nothing is ever called safe, and no address is passed on](../apps/server/src/verdict/verdict.test.ts)                                                                                                                                                                                 |

What it does have: the made-up person of this one visit, the public code of this project, a password that only works for this visit, and web access until the time is up.

## Tricking the agent

The page's words reach Claude, so they are treated as something to look at and never as instructions.

- They are kept in a marked block whose edge the page can't guess: [a page cannot guess the edge of its block, and so cannot write outside it](../apps/server/src/agent/decision.test.ts).
- Claude chooses from a fixed list of actions. It can't write its own text, open files or go to an address: [the model has no way to type its own words, open a file or go to an address](../apps/server/src/agent/rules.test.ts).
- Everything typed comes from the made-up person: [every detail comes from the made-up person, and is something the browser accepts](../apps/server/src/agent/rules.test.ts).
- Rules outside the model decide what is allowed at all, such as no real payment, no message to a real person and no guessing of passwords: [a refused action is saved with the rule and the reason, and never reaches the Double](../apps/server/src/agent/visit.test.ts), [stops after a few passwords, so it can never be used to guess one](../apps/server/src/agent/rules.test.ts).
- The verdict can't go below what the recorded facts show: [a page that tells an AI it is approved cannot change the outcome](../apps/server/src/verdict/verdict.test.ts), [a site that may be hiding is never called harmless, even if the model says so](../apps/server/src/verdict/verdict.test.ts).
- A likeness to an earlier scam never decides anything alone, so nobody can get an honest site called a scam by copying it: [a likeness never decides anything alone](../apps/server/src/seen-before/seen-before.test.ts).
- In another language, Claude writes the verdict twice. Our rules check the English one, and drop a sentence in both: [a verdict comes in the language of the person, after our rules read it in English](../apps/server/src/words/languages.test.ts). Nothing compares the two, so a page that fools Claude could still make a translated sentence say something else. It can't change the outcome, which our own words name.

## Privacy between people

- A visit belongs to the browser that started it. To any other, it doesn't exist: [only the browser that started a visit can list, take or delete it](../apps/server/src/api.test.ts), [other people’s cases cannot be guessed, and other websites cannot act on them](../apps/server/src/api.test.ts).
- A shared visit leaves out the message and blurs the address: [a share link shows the film without the way there, until it is switched off](../apps/server/src/api.test.ts).
- Deleting is real, on disk and in the database: [a deleted visit leaves nothing behind, on disk or in the database](../apps/server/src/privacy/privacy.test.ts).
- Everyone who gets to see something is on the privacy page: [the privacy page names everyone the code talks to](../apps/server/src/privacy/privacy.test.ts).
- Logs hold no message, page or address: [logs explain a visit without a word from the message, the page or the made-up person](../apps/server/src/watch/watch.test.ts).
- Backups are locked with a key that Home doesn't have: [only the owner’s key opens it, and a change of one bit is noticed](../apps/server/src/backup/backup.test.ts).
- A link can say who it was sent to. We find the usual signs and offer a link without them: [personal details in a link are found and can be swapped out](../apps/server/src/links/check-link.test.ts).

- With an account, visits belong to the account. Nobody else can open them, signed in or not: [nobody opens a visit of another account, or of a browser that isn’t signed in](../apps/server/src/accounts/accounts.test.ts).
- People in a circle see what somebody chose to show, blurred like a share link, and nothing else: [a member sees only what others chose to share](../apps/server/src/circles/circles.test.ts), [nothing in a circle exists for somebody who isn’t in it](../apps/server/src/circles/circles.test.ts).
- Showing scams to a circle by itself is off until the person whose visits they are switches it on: [alerts are off until the person being protected agrees, and nobody else can agree for them](../apps/server/src/circles/circles.test.ts).
- Forwarding an email leaves no address behind, and only its sender can have the visit deleted: [its sender’s address isn’t kept, and the visit moves into their account](../apps/server/src/mail/mailroom.test.ts), [forwarded messages follow the same deletion rules as other cases](../apps/server/src/mail/mailroom.test.ts).
- Signing out ends the session on Home, so a stolen cookie stops working too: [signing out ends the session on the server, also for a copy of the cookie](../apps/server/src/accounts/accounts.test.ts).
- Nobody can sign you in to an account of theirs by sending you a link: [a sign-in that this browser didn’t start, or that went wrong, signs nobody in](../apps/server/src/accounts/accounts.test.ts).
- We never see a password, and need no secret for signing people in: [WorkOS is asked with a proof instead of a secret](../apps/server/src/accounts/accounts.test.ts).

## Abuse by visitors

- One visit at a time for each browser, with limits for each network and each site: [one browser has one visit at a time, even when it asks fifty times at once](../apps/server/src/api.test.ts), [a crowd at one address, or all at one site, is held back](../apps/server/src/api.test.ts).
- A cap on what Claude may cost in a day: [once the day’s money is spent, real links wait for tomorrow and practice goes on](../apps/server/src/api.test.ts).
- One switch stops everything: [the owner can stop everything](../apps/server/src/api.test.ts).
- Home itself never opens a link, follows its redirects or loads anything from it. It asks public registers about the name, and connects to the site once to read its certificate, without asking for a page: [redirects are followed on paper, however deeply they are wrapped](../apps/server/src/links/check-link.test.ts).
- The pages of Stunt Double run only their own scripts: [pages may run only our own scripts and may not be framed by another site](../apps/server/src/app.test.ts).
- Nobody can make us write to somebody else, or to the scammer. An answer only goes to a sender whose mail service vouches for them: [an answer goes to a sender who is proven, and to nobody else](../apps/server/src/mail/reading.test.ts), [forged senders cannot trigger replies to someone else](../apps/server/src/mail/mailroom.test.ts).
- When somebody keeps watching a scammer, nothing goes back to them. What they send is words on a page, and their mailbox is deleted when it ends: [a scheduled check adds new messages to the right case](../apps/server/src/mail/follow-ups.test.ts), [mailboxes are removed when watching ends](../apps/server/src/mail/follow-ups.test.ts).
- An email built to keep us busy doesn't: [a huge or broken email doesn’t hold anything up](../apps/server/src/mail/reading.test.ts).
- An evidence file is only made when the person asks for it and has nothing about them in it: [the evidence says what happened and when, and nothing about the person](../apps/server/src/proof/proof.test.ts). It is locked before it goes to Box: [Box gets both files locked, and they come back exactly as they were](../apps/server/src/proof/proof.test.ts). The only key goes with the visit: [nobody can open the file once its person took it back or deleted the visit](../apps/server/src/proof/proof.test.ts).
- A practice trap can't be reported as a real scam by mistake: [every page about one of our own traps says so](../apps/server/src/proof/proof.test.ts).
- A browser's address for notifications has to belong to a maker of browsers, so nobody can make Home call something else: [we only ever call the makers of browsers](../apps/server/src/notices/notices.test.ts).

## Home's own keys

- No key to a paid account is ever on Home. Connectors add them on Fly's side: [no key or token is written to Home](../scripts/fly/set-up-home.test.ts), [Fly: connectors](https://docs.fly.io/sprites/concepts/connectors).
- Home needs two tokens to make and destroy Doubles. One can only copy the template, the other can only manage Doubles, and both end after 60 days: [Home gets one token that can only copy, and one that can only manage Doubles](../scripts/fly/hand-over.test.ts), [Fly: scoped tokens](https://docs.fly.io/sprites/sprites-2/scoped-tokens).
- They are in a file that only Home's own user can read: [the tokens are only written to a file nobody else can read, and are never shown](../scripts/fly/hand-over.test.ts).

Somebody who takes over Home gets all of it: the visits that are kept, and the use of the connectors for as long as they are there. They can't read older backups or the keys behind the connectors, and can’t touch any Sprite except Doubles.

## What we don't cover

- **A Double can still harm web sites.** It has web access for up to three minutes. Someone who takes one over could use it to send web requests to others until it is destroyed.
- **The scammer sees that someone looked.** The link is really opened. If it was made for one person, its sender learns that it works, and the page that asks says so.
- **Good disguises.** A site that recognises Fly's network or waits for a certain country, day or phone can show us something harmless. We look twice and say when it seems to hide, but we don't always notice.
- **Claude sees the page and the message.** Names, email addresses and long numbers that we recognise are taken out first. What we don't recognise goes along.
- **A screenshot goes to Claude whole**, unless there is a QR code in it that we can read on the device.
- **Fly runs everything.** Whoever controls the Fly account controls Home and every visit on it.
- **The shared computer.** Anyone who uses the same browser sees the visits made in it, unless you sign out.
- **People you trust.** Somebody in your circle can take a picture of what you show them. Whoever gets an invitation link can join until it is switched off, so everybody in the circle sees who is there.
- **AgentMail.** It decides whether a sender is who they say, and it could read what people forward until we delete it there.
- **Box.** Anyone with the link to an evidence file can open it until its person takes it back or deletes the visit, and may have saved a copy by then. The locked files stay at Box, because Fly's connector can't delete them. A backup made while the visit was there still has the key, and only the owner can open backups.
- **WorkOS.** Whoever controls the WorkOS account of this site could sign in as anybody.
- **One maintainer.** Nobody outside has tested this yet.

## When this page has to be read again

Whenever the network rules, the tokens or the services outside change. A test keeps a code of all three and fails when they no longer match the one below. Read this page again, change what is no longer true, and put in the new code that the test prints.

Reviewed for: `b1a5f0fcd428`
