# Contributing

Thank you for helping. Small fixes can go straight into a pull request. For anything larger, open an issue first, so nobody does work that can't be used.

Security problems go to [the private form](SECURITY.md), never into an issue.

## Work on it

You need Node.js 24.12 or later.

```sh
npm install
npx playwright-core install chromium   # the browser that Doubles use
npm run dev                            # API on http://localhost:8080, web app on http://localhost:5173
npm run build && npm run practice      # the whole product, against our own traps
npm run check                          # types, lint, formatting, tests and build
```

Settings are optional for local work. Copy `.env.example` to `.env` to change any.

Run one test file with `npx vitest run <file>`. The tests in `apps/web` start a real browser and take a while, so on a small computer leave those to GitHub.

[Architecture](docs/architecture.md) explains what lives where.

## Rules of the house

- **Never open a real scam on your own computer.** Tests use our practice traps and nothing else.
- **No real names, cards or numbers**, also not in tests. `personas/` makes people who can't exist.
- **Never call a link safe**, in code or in words. Only say what happened.
- **Words are part of the design.** Plain language, short sentences, no jargon. [Design](docs/design.md) has the details.
- **Changed a text?** Run `npm run texts`, which brings the [translations](docs/languages.md) in step.
- **A new service outside** has to be on the list in `packages/shared/src/outside.ts`, which is what the privacy page shows. A test finds the ones you forget.
- **Database changes** are a new file in `apps/server/src/store/migrations`. Never edit an old one.

## Add a practice trap

Practice traps are described in `packages/range/src/sites.ts`, without any HTML. Copy the one that is closest to yours and change:

- `id`: also its address, `https://<id>.example.com/`
- `brand`, `colours`: an invented company. Never copy a real one.
- `expected`: the verdict it should get
- `asks`: everything it tries to collect, in order
- `pages`: each with a title, text, and a form that leads to the next page

Then:

1. Run `npx vitest run packages/range apps/server/src/verdict`. These walk through every trap, and check that yours gets the verdict you expect.
2. Run `npm run eval`. It shows whether the rules still judge all the others the same way.
3. If people should be able to pick it on the first page, add the message it arrives in to `packages/shared/src/practice.ts`.

If your trap gets the wrong verdict, that is the most useful thing you can bring. Say so in the pull request, even without a fix.

## Pull requests

One subject each, straight against `main`. Say what changes for the people who use it, how you checked it, and what you didn't check. All checks have to pass.
