const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

const decode = (text: string): string =>
  text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w{2,8}));/gi, (whole, ten, hex, name) => {
    if (typeof name === "string") return ENTITIES[name.toLowerCase()] ?? whole;
    const code = typeof ten === "string" ? Number(ten) : parseInt(String(hex), 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });

/** Nothing in these is for people to read. */
const UNSEEN = new Set(["style", "script", "title"]);
const NEW_LINE = new Set(["br", "/p", "/div", "/tr", "/li", "/h1", "/h2", "/h3", "/h4"]);

/** Where a tag ends. A `>` between quotes doesn’t count, because that would hide what follows. */
function endOf(html: string, from: number): number {
  for (let at = from; at < html.length; at++) {
    const sign = html[at];
    if (sign === ">") return at;
    if ((sign === '"' || sign === "'") && /=\s{0,9}$/.test(html.slice(Math.max(0, at - 10), at))) {
      at = html.indexOf(sign, at + 1);
      if (at === -1) return -1;
    }
  }
  return -1;
}

/**
 * The words of an email that is laid out like a page, and the addresses behind them. It goes
 * through it once from front to back, so nobody can write one that takes us forever.
 */
export function readLayout(html: string): { words: string; links: string[] } {
  const lower = html.toLowerCase();
  const links: string[] = [];
  let words = "";
  let at = 0;
  for (;;) {
    const start = html.indexOf("<", at);
    words += html.slice(at, start === -1 ? undefined : start);
    if (start === -1) break;
    if (html.startsWith("<!--", start)) {
      const end = html.indexOf("-->", start + 4);
      if (end === -1) break;
      at = end + 3;
      continue;
    }
    const name = /^\/?[a-z][a-z\d]*/.exec(lower.slice(start + 1, start + 12))?.[0];
    if (!name) {
      words += "<";
      at = start + 1;
      continue;
    }
    const end = endOf(html, start + 1);
    if (end === -1) break;
    at = end + 1;
    if (NEW_LINE.has(name)) words += "\n";
    if (name === "a") {
      const [, link = ""] =
        /\shref\s{0,9}=\s{0,9}["']?([^"'\s>]{1,4096})/i.exec(html.slice(start, end)) ?? [];
      if (/^https?:\/\//i.test(link)) links.push(decode(link));
    }
    if (UNSEEN.has(name)) {
      at = lower.indexOf(`</${name}`, at);
      if (at === -1) break;
    }
  }
  return { words: decode(words), links };
}
