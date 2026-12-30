import type { SharedVisit } from "@stunt-double/shared";
import { PRODUCT_NAME } from "@stunt-double/shared/product";
import { OUTCOME_NAMES } from "@stunt-double/shared/words";
import { blur, blurAll } from "../sharing/redact.ts";

export interface Words {
  text: string;
  html: string;
}

type Part = string | { list: string[] } | { button: string; to: string };

const escape = (text: string): string =>
  text.replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);

/** One letter, as plain words and with a bit of colour. Nothing in it is loaded from anywhere. */
function write(title: string, parts: Part[]): Words {
  const text = parts.map((part) =>
    typeof part === "string"
      ? part
      : "list" in part
        ? part.list.map((line) => `- ${line}`).join("\n")
        : `${part.button}: ${part.to}`,
  );
  const html = parts.map((part) =>
    typeof part === "string"
      ? `<p style="margin:14px 0">${escape(part)}</p>`
      : "list" in part
        ? `<ul style="margin:14px 0;padding-left:22px">${part.list.map((line) => `<li style="margin:6px 0">${escape(line)}</li>`).join("")}</ul>`
        : `<p style="margin:22px 0"><a href="${escape(part.to)}" style="display:inline-block;padding:14px 22px;border-radius:12px;background:#d7142a;color:#ffffff;font-weight:bold;text-decoration:none">${escape(part.button)}</a></p>`,
  );
  return {
    text: [title, ...text, PRODUCT_NAME].join("\n\n"),
    html: `<div style="max-width:560px;color:#10235a;font:16px/1.5 Verdana,Arial,sans-serif"><h1 style="margin:0 0 14px;font-size:28px;line-height:1.15">${escape(title)}</h1>${html.join("")}<p style="margin:26px 0 0;font-weight:bold">${PRODUCT_NAME}</p></div>`,
  };
}

const many = (count: number, one: string, more: string): string =>
  count === 1 ? one : `${count} ${more}`;

function files(names: string[]): Part[] {
  if (names.length === 0) return [];
  const them = names.length === 1 ? "it" : "them";
  return [
    `The message came with ${many(names.length, "a file", "files")}: ${names.join(", ")}. We didn’t open ${them}, and you shouldn’t either.`,
  ];
}

export function verdictLetter(
  visit: SharedVisit,
  about: { film: string; otherLinks: number; files: string[]; keepDays: number },
): Words {
  const { verdict } = visit;
  if (!verdict) throw new Error("There is no verdict to write about");
  const bad = verdict.outcome === "scam" || verdict.outcome === "very_suspicious";
  const { otherLinks } = about;
  return write(`${OUTCOME_NAMES[verdict.outcome]}.`, [
    `Our Double opened the link to ${visit.address} for you. ${verdict.headline}`,
    ...(verdict.claims.length > 0
      ? ["How we know:", { list: verdict.claims.map(({ text }) => text) }]
      : []),
    bad
      ? "Don’t tap anything in that message. If you already gave them something, the page with the film says what to do first."
      : verdict.outcome === "could_not_tell"
        ? "Treat it as a trap until you know better. Ask the sender about it, using a number or an app you already had."
        : "This is only what happened this time. If you weren’t expecting the message, go to the site yourself instead of using the link.",
    { button: "Watch the film", to: about.film },
    ...(otherLinks > 0
      ? [
          `There ${otherLinks === 1 ? "was one more link" : `were ${otherLinks} more links`} in it. We only opened the one that looked most like a trap.`,
        ]
      : []),
    ...files(about.files),
    `Whoever has the link to the film can watch it. Everything is deleted after ${about.keepDays} days. To delete it now, answer this email with the word “delete”.`,
  ]);
}

export const failedLetter = (why: string | null, site: string, keepDays: number): Words =>
  write("The visit didn’t work.", [
    why ? blurAll(why) : "The Double was called back before it got there.",
    "That says nothing about the message, so be careful with it. You can forward it again, or paste its link on our site.",
    { button: "Open the site", to: site },
    `What we have of it is deleted after ${keepDays} days, or as soon as you answer this email with the word “delete”.`,
  ]);

export const nothingToOpenLetter = (names: string[]): Words =>
  write("There’s no link in that.", [
    "We looked for a link in the email you sent, and for one in its pictures. If you can see one, take a screenshot and send us that.",
    ...files(names),
    "Be careful anyway. Some scams only want you to call or to write back.",
  ]);

/** Some links do something the moment they are opened, so whoever got the email has to agree. */
export const askFirstLetter = (host: string, site: string): Words =>
  write("We haven’t opened it yet.", [
    `The link to ${blur(host)} may do something just by being opened, such as confirm an order or sign you out of a list. If you still want us to go there, paste it on our site and say so there.`,
    { button: "Open the site", to: site },
  ]);

export const refusedLetter = (why: string, site: string): Words =>
  write("We can’t send a Double for that.", [why, { button: "Open the site", to: site }]);

export const deletedLetter = (): Words =>
  write("It’s gone.", [
    "We deleted the visit, its film and the message you sent us. The link to the film doesn’t work any more.",
  ]);
