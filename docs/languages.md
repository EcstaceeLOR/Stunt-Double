# Languages

Scams come in every language, and the scam doesn't have to be in yours. Someone who reads Spanish can send a Double into an English page. The film, the captions, the verdict and what to do next come back in Spanish.

Spanish, Arabic and Nigerian Pidgin are drafts. Nobody who speaks them fluently has read them yet, so the site doesn't offer them. To look at one, open `/?language=es`, `/?language=ar` or `/?language=pcm`.

## Check a language

1. Open the site with the link above and make a practice visit. A note at the foot of each page says that the translation hasn't been checked.
2. Read `packages/shared/texts/<code>.json`. The English is on the left, and the translation is on the right.
3. Correct what is wrong, unclear or stiff. The person who reads it may be worried, so short and plain wins over exact.
4. Put your name, or whatever you want to be called, in `checkedBy`. From then on, the language is offered at the foot of every page and chosen for devices that are set to it.

The parts that matter most are the verdicts, "Did you already give them something?" and the steps below it. Someone may act on those within the minute.

## Add a language

```sh
npm run texts -- pl Polski
```

That makes `packages/shared/texts/pl.json` with every text, still without a translation. The file is all a language needs. No code changes.

- Keep the numbered holes, such as `{0}`. They may go anywhere in the sentence.
- Where the words depend on a number, write one for each form: `{ "one": "{0} wizyta", "few": "{0} wizyty", "other": "{0} wizyt" }`. The names of the forms are those of [`Intl.PluralRules`](https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Intl/PluralRules).
- A text left at `null` stays English.
- `direction` is `rtl` for languages that go from right to left. Pages and the show are then mirrored.

## When the English changes

Run `npm run texts`. It adds new texts to every file and removes those that are gone. `npm test` fails if this was forgotten, if a hole got lost, or if a page shows a text that can't be translated.

## How it works

The English text is the key, so the code stays readable: a page just says "Send the Double". Every element of a page goes through `apps/web/src/words/`, which looks its text up. Sentences that are put together from parts, such as a line of a film, are recognised by their pattern (`packages/shared/src/translate.ts`).

Visits are kept in English and translated when somebody looks. That way, a shared film is in the language of whoever opens it. Claude's own sentences are the exception. Claude writes those in the language of the person who sent the Double, and they stay in it. It also writes the verdict in English, so that our own rules can check it for things we never say.

What others wrote is never translated: the message, the page, a scammer's emails and people's names. They are marked with `translate="no"`.

## What stays in English

- Answers to forwarded emails, because an email doesn't say which language its sender reads.
- The report for taking a page down. The companies that get it work in English.
- The owner's page and these guides.
- The practice traps.

The recorded voice is English too. In other languages, the device reads the film out loud if it has a voice for it. If not, the player says so and the captions carry the film.
