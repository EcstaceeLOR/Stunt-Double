# Checking the verdicts

A change to a prompt or a rule can make some verdicts better and others worse. `npm run eval` judges cases we know the answer to and says what changed.

```sh
npm run eval                        # from the facts alone: free, and done in seconds
npm run eval -- --claude            # Claude writes the verdicts from saved visits
npm run eval -- --claude --visits   # Claude also makes the visits to our own traps
```

Anything with `--claude` costs money and never more than `--budget`, which is $1 if you leave it out. It uses `ANTHROPIC_API_KEY` from `.env`.

## What it reports

Missed scams come first, because a wrong "nothing bad happened" can cost someone their savings. Then come false alarms, cases where it couldn't tell but should have, the cost and the time. The run fails if a scam is missed that wasn't missed before. GitHub checks the facts-only version for every change.

`--save` keeps the result as the new one to compare with, in `scripts/eval/baseline.json` or `baseline-claude.json`.

| Truth    | Verdict               | Counts as     |
| -------- | --------------------- | ------------- |
| Scam     | Scam, very suspicious | Right         |
| Scam     | We couldn't tell      | Couldn't tell |
| Scam     | Nothing bad happened  | **Missed**    |
| Harmless | Nothing bad happened  | Right         |
| Harmless | We couldn't tell      | Couldn't tell |
| Harmless | Scam, very suspicious | False alarm   |

## The cases

- `trap/…`: our own practice sites.
- `written/…`: pages we wrote after the kinds of scam that police and banks warn about most, and honest look-alikes. No real page was copied.
- `saved/…`: real visits. There are none yet.

A perfect score on these only means that nothing got worse. Most of them were written by the same people who wrote the rules, so they say little about scams nobody here has thought of. Saved visits are what fills that gap.

## Add a real visit

1. Open the visit, choose **Download this visit** and unzip it.
2. Find out what the site really is from someone other than us: the company it names, the police, or a public list.
3. Run `npm run eval:add -- <folder> scam "Reported by the bank on 3 January 2027"`.
4. Read the new file in `scripts/eval/saved`. The names, cards and codes in it are the Double's own. Take out anything that is about a real person.
