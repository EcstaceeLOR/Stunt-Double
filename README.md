# Stunt Double

**It gets scammed so you don't.**

Send Stunt Double a suspicious link. A throwaway cloud computer with a made-up identity opens it, walks through the trap, and comes back with a replay of what would have happened to you.

> In active development. The [issues](https://github.com/EcstaceeLOR/Stunt-Double/issues) show what is built and what is next.

## Develop

You need Node.js 24.12 or later.

```sh
npm install
npx playwright-core install chromium   # the browser the Double drives, used by the tests
npm run dev      # API on http://localhost:8080, web app on http://localhost:5173
npm run check    # type check, lint, formatting, tests and build, all at once
npm run build && npm run practice   # the whole product against our own practice traps
```

Practice mode needs no account, no key and no money. The Double is a browser on your own computer, so it only opens the practice sites, never a real link.

Settings are optional for local work. To change any, copy `.env.example` to `.env`.

| Folder            | What it holds                                          |
| ----------------- | ------------------------------------------------------ |
| `apps/web`        | The web app                                            |
| `apps/server`     | The API, the queue and the agent's brain               |
| `packages/puppet` | The browser controller that runs on a throwaway Double |
| `packages/shared` | Types and rules used by all of them                    |

## Licence

[Apache 2.0](LICENSE)
