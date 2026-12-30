import type { CaseView } from "@stunt-double/shared";
import { narrate } from "@stunt-double/shared/narration";
import { SHORT_NAMES } from "@stunt-double/shared/words";
import { clean, unlink, writeReport } from "../takedown/report.ts";
import { linesOf, PAGE, Pdf, type TextStyle } from "./pdf.ts";

const NAVY = [16, 35, 90] as const;
const RED = [215, 20, 42] as const;
const YELLOW = [255, 199, 44] as const;
const WHITE = [255, 255, 255] as const;

const LEFT = 48;
const WIDTH = PAGE.width - 2 * LEFT;
const BOTTOM = PAGE.height - 56;
const HEAD: TextStyle = { size: 15, bold: true };
const BODY: TextStyle = { size: 10.5 };

type Pictures = (id: string) => Promise<Uint8Array | null>;

/**
 * What happened, for a bank or the police: the address, the reasons and a picture of every step.
 * It has only what was recorded, and nothing about the person. Null when this wasn’t a scam for
 * certain, like the report it is made from.
 */
export async function evidencePdf(
  view: CaseView,
  pictureOf: Pictures,
  film: string | null,
): Promise<Buffer | null> {
  const report = writeReport(view);
  const run = view.runs.at(-1);
  if (!report || !run || !view.verdict) return null;
  const { practice } = report;
  const pdf = new Pdf();
  let y = 0;

  const page = (): void => {
    pdf.addPage();
    pdf.box(0, 0, PAGE.width, 44, RED);
    pdf.text(LEFT, 28, "Stunt Double", { size: 15, bold: true, colour: WHITE });
    y = 78;
    // On every page, so that no single one can be taken for the real thing.
    if (!practice) return;
    pdf.box(0, 44, PAGE.width, 26, YELLOW);
    const said = "PRACTICE ONLY. This is a trap we built ourselves. Don’t report it to anyone.";
    pdf.text(LEFT, 61, said, { size: 10.5, bold: true });
    y = 104;
  };
  const write = (text: string, style: TextStyle, indent = 0): void => {
    for (const line of linesOf(text, WIDTH - indent, style)) {
      if (y > BOTTOM) page();
      pdf.text(LEFT + indent, y, line, style);
      y += style.size * 1.42;
    }
  };
  const heading = (text: string): void => {
    y += 14;
    if (y > BOTTOM - 40) page();
    write(text, HEAD);
    y += 2;
  };
  const day = new Intl.DateTimeFormat("en-GB", {
    ...{ dateStyle: "long", timeStyle: "medium", timeZone: "UTC" },
  });
  const clock = (at: number) => new Date(run.startedAt + at).toISOString().slice(11, 19);

  page();
  y += 14;
  write(practice ? "A practice scam, step by step" : "Evidence of a scam page", {
    size: 25,
    bold: true,
  });
  y += 4;
  write(unlink(report.page), { size: 13, bold: true, colour: RED });
  write("The address is written so that nobody can open it by accident.", BODY);

  heading("When it was opened");
  write(`${day.format(run.startedAt)}, in UTC. All other times in this file are in UTC too.`, BODY);

  const asked = new Set(run.steps.flatMap(({ requested }) => requested));
  asked.delete("other");
  if (asked.size > 0) {
    heading("What it asked for");
    write([...asked].map((item) => SHORT_NAMES[item]).join(", "), BODY);
  }
  const reasons = view.signals.filter(({ state }) => state === "warning");
  if (reasons.length > 0) {
    heading("Why it is a scam");
    for (const { summary } of reasons) {
      if (y > BOTTOM) page();
      pdf.text(LEFT, y, "•", BODY);
      write(unlink(summary), BODY, 12);
      y += 3;
    }
  }
  heading("How this was made");
  write(
    "Stunt Double opened the page on a separate computer that was made for this one visit and destroyed afterwards. It played the part of somebody who falls for it. The name, address, card and codes it typed were all made up and belong to nobody. The pictures show the page exactly as it looked at that moment.",
    BODY,
  );

  if (film) {
    heading("There is a film as well");
    write(film, BODY);
  }

  // The first page speaks for itself, whatever language the verdict was written in.
  const verdict = { ...view.verdict, headline: "The first page says why" };
  const lines = narrate({ run, verdict });
  const HIGH = 330;
  const BESIDE = 178;
  page();
  for (const [index, step] of run.steps.entries()) {
    const shot = run.media.find(({ kind, at }) => kind === "screenshot" && at === step.at);
    const jpeg = shot ? await pictureOf(shot.id) : null;
    if (y + (jpeg ? HIGH : 60) > PAGE.height - 30) page();
    const top = y;
    if (jpeg) pdf.picture(jpeg, { x: LEFT, y: top, width: BESIDE - 20, height: HIGH }, NAVY);
    y += 12;
    const beside = (text: string, style: TextStyle): void => {
      write(text, style, BESIDE);
    };
    beside(`Step ${index + 1}, at ${clock(step.at)}`, { size: 13, bold: true });
    y += 3;
    beside(lines[index] ?? step.note, BODY);
    y += 6;
    beside(unlink(clean(step.pageUrl)), { size: 9 });
    const given = step.handedOver.filter((item) => item !== "other");
    if (given.length > 0 && step.target?.typed) {
      y += 6;
      beside("Made up and typed in", { size: 9, bold: true });
      beside(step.target.typed, { size: 9 });
    }
    y = Math.max(y, top + (jpeg ? HIGH : 0)) + 26;
  }
  return pdf.end(practice ? "Practice scam" : "Evidence of a scam page");
}
