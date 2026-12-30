import { type Say, type Translation, translator } from "@stunt-double/shared/translate";

// Adding a file there is all it takes to add a language.
const FOLDER = "../../../../packages/shared/texts/";
const names = import.meta.glob<string>("../../../../packages/shared/texts/*.json", {
  eager: true,
  import: "name",
});
const checks = import.meta.glob<string | null>("../../../../packages/shared/texts/*.json", {
  eager: true,
  import: "checkedBy",
});
const files = import.meta.glob<string>("../../../../packages/shared/texts/*.json", {
  eager: true,
  import: "default",
  query: "?url&no-inline",
});

export const LANGUAGES = Object.entries(names).map(([path, name]) => ({
  code: path.slice(FOLDER.length, -".json".length),
  name,
  /** A fluent speaker has read it. Others are only for whoever has the link to try them. */
  checked: Boolean(checks[path]),
}));

const COOKIE = "language";
const YEAR_S = 365 * 24 * 60 * 60;

/** The one that was picked, or else the first one of this device that we speak. */
function pick(): string {
  const wanted = new URLSearchParams(location.search).get(COOKIE);
  const picked = wanted ?? /(?:^|; )language=([\w-]+)/.exec(document.cookie)?.[1];
  if (picked === "en" || LANGUAGES.some(({ code }) => code === picked)) return picked ?? "en";
  for (const own of navigator.languages) {
    const [code] = own.split("-");
    if (code === "en") break;
    if (LANGUAGES.some((one) => one.checked && one.code === code)) return code ?? "en";
  }
  return "en";
}

/** Known from the first moment on, so that dates can be written in it. */
export const language = pick();
export const isEnglish = language === "en";
/** For dates and numbers. English follows the device, because there are many ways to write those. */
export const locale = isEnglish ? undefined : language;

/** Everything that has a direction goes the other way, the show included. */
export let isMirrored = false;
let inWords: Say = (text) => text;
/** Says one of our texts in the language of whoever reads it. */
export const say: Say = (text) => inWords(text);

const remember = (code: string): void => {
  // The server needs to know it too, for the verdict and for notifications.
  document.cookie = `${COOKIE}=${code}; path=/; max-age=${YEAR_S}; samesite=lax`;
};

/** Before the first page is drawn. Without its texts, everything is in English. */
export async function loadLanguage(): Promise<void> {
  if (new URLSearchParams(location.search).has(COOKIE) || !isEnglish) remember(language);
  const file = files[`${FOLDER}${language}.json`];
  if (!file) return;
  try {
    const { direction, texts } = (await (await fetch(file)).json()) as Translation;
    inWords = translator(language, texts, direction);
    isMirrored = direction === "rtl";
    document.documentElement.lang = language;
    document.documentElement.dir = direction;
    // The headline font only has Latin letters.
    const { script } = new Intl.Locale(language).maximize();
    document.documentElement.dataset["letters"] = script === "Latn" ? "latin" : "own";
  } catch {
    // Everything stays readable, only not in the right language.
  }
}

/** Every page is written again from the start. */
export function speak(code: string): void {
  remember(code);
  const { pathname } = location;
  location.replace(pathname);
}
