# Stunt Double

**It gets scammed so you don't.**

You get a message with a link and you're not sure about it. Send it to Stunt Double. A throwaway cloud computer opens the link as a made-up person, types in a made-up card, and walks into the trap. You get the film of what would have happened to you, a straight answer, and what to do next. Then the computer is destroyed.

![The verdict on a fake parcel page: "This is a scam", with what the page would have taken and the film of the visit](docs/pictures/verdict.jpg)

## How it works

1. **You paste a message**, share it from your phone, or drop in a screenshot or a QR code.
2. **Home copies a clean Sprite.** A [Sprite](https://fly.io/sprites) is a small cloud computer from Fly.io. The copy is the Double. It has no key, no account and no way back to Home.
3. **The Double plays the victim.** Claude looks at each page and picks what a hurried person would do next, from a fixed list. Everything typed belongs to a person who doesn't exist.
4. **The facts are checked.** Did the page accept a card that no bank ever gave out? Is it on somebody else's address? How old is that address?
5. **You get the verdict and the film.** Every reason leads to the moment that shows it. If it was a scam, there's help for people who already fell for it, and a report that can get the page taken down.
6. **The Double is destroyed**, whatever happened.

If the page seems to hide from it, a second Double goes in with another phone. If the same scam was seen before under another name, you're told.

## What it won't do

- It never says that a link is safe, only what happened this time.
- It never talks to real people, pays with real money or guesses passwords.
- It can miss things. A page can hide from it, or only turn nasty a day later.
- The scammer can see that somebody opened the link.

[The threat model](docs/threat-model.md) says what is protected, how that is tested, and what isn't covered.

## Try it on your own computer

You need Node.js 24.12 or later. No account, no key, no money.

```sh
npm install
npx playwright-core install chromium
npm run build && npm run practice
```

Open the address it prints and pick **Try one of our traps**. Here the Double is a browser on your own computer, so it only opens our own practice sites and never a real link.

To check real links, [run your own on Fly.io](docs/self-hosting.md).

## Built with

- **Fly.io Sprites**: Home, the template, and a new Double for every link
- **Sprites connectors**: Claude, and if you want them Deepgram for the voice, Pinecone to recognise old scams, AgentMail for forwarded emails, Box for evidence files and Tigris for backups. No key is ever on a Sprite.
- **Claude Haiku 5.5** plays the target, and **Claude Opus 5.6** weighs up the visit, reads screenshots and steps in when Haiku can't answer
- TypeScript, Hono, SQLite, React, and a stunt show drawn on a canvas

## Read more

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
