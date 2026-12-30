/** Greetings that name nobody, and so say something about the sender instead. */
const NOBODY =
  "customer|client|user|member|sir|madam|friend|account|valued|winner|beneficiary|parent|student|applicant|candidate|taxpayer|colleague|team|all|there|mum|mom|dad|mrs?|ms|miss|dr"
    .split("|")
    .map((word) => `[${word.charAt(0).toUpperCase()}${word.charAt(0)}]${word.slice(1)}`)
    .join("|");
const NAME = "\\p{Lu}[\\p{L}'’-]+";

const HIDDEN: [RegExp, string][] = [
  [/[\w.+-]+(?:@|%40)[\w-]+(?:\.[\w-]+)+/g, "[email address]"],
  [
    new RegExp(
      `(?<=\\b(?:[Dd]ear|[Hh]i|[Hh]ello|[Hh]ey|[Mm]rs?|[Mm]s|[Mm]iss|[Dd]r)\\.?,? )(?!(?:${NOBODY})\\b)${NAME}(?: ${NAME}){0,2}`,
      "gu",
    ),
    "[name]",
  ],
  // Phone, card, account and parcel numbers. Prices, dates and times are too short to match.
  [/(?<![\w/.=-])\+?\d(?:[ ()-]{0,2}\d){6,}(?![\w/])/g, "[number]"],
];

/**
 * Takes out what a message says about the person it was sent to, before it goes to anyone else.
 * Links stay as they are, because where they lead is the whole question.
 */
export const hidePersonal = (text: string): string =>
  HIDDEN.reduce((left, [what, instead]) => left.replace(what, instead), text);
