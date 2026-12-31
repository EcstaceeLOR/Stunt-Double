import type { CaseView } from "@stunt-double/shared";
import { expect, test } from "vitest";
import { framesOf } from "./frames.ts";
import { headlineOf, moodOf, stagesDone } from "./headline.ts";

type Run = CaseView["runs"][number];
type StepOf = Run["steps"][number];

const step = (index: number, more: Partial<StepOf> = {}): StepOf => ({
  id: `step_${String(index).padStart(22, "0")}`,
  index,
  at: 1000 * (index + 1),
  note: `Step ${index}`,
  action: "fill",
  pageUrl: "https://parcel-fee.example/",
  pageTitle: "",
  requested: [],
  handedOver: [],
  target: null,
  speaksToAi: false,
  blockedBy: null,
  ...more,
});
const typed = (label: string, answer: string) => ({ label, box: null, typed: answer });
const run = (steps: StepOf[], pictures: number[]): Run => ({
  id: "run_0000000000000000000000",
  attempt: 1,
  templateVersion: null,
  persona: null,
  stopReason: null,
  startedAt: 0,
  finishedAt: null,
  stages: [{ stage: "visiting", at: 0 }],
  steps,
  media: pictures.map((at, n) => ({
    id: `ev_${String(n).padStart(22, "0")}`,
    kind: "screenshot",
    at,
  })),
});
const view = (more: Partial<CaseView>): CaseView => ({
  id: "case_0000000000000000000000",
  status: "running",
  url: "https://parcel-fee.example/",
  failureReason: null,
  createdAt: 0,
  updatedAt: 0,
  link: { decision: "refuse", reason: "not_a_link", message: "" },
  ahead: null,
  runs: [],
  signals: [],
  verdict: null,
  share: null,
  watching: null,
  ...more,
});

test("what was handed over grows with the film, each thing once", () => {
  const frames = framesOf(
    "/cases/1",
    run(
      [
        step(0, { handedOver: ["full_name"], target: typed("Name", "June Marlow") }),
        step(1, { handedOver: ["card_number"], target: typed("Card", "4111") }),
        step(2, { handedOver: ["card_number", "other"], target: typed("Card again", "4111") }),
      ],
      [1000, 2000, 3000],
    ),
  );
  expect(frames.map(({ taken }) => taken.map(({ name }) => name))).toEqual([
    ["Name"],
    ["Name", "Card number"],
    ["Name", "Card number"],
  ]);
  expect(frames[1]?.taken[1]?.answer).toBe("4111");
});

test("a picture that was not saved is stood in for by the one before", () => {
  const frames = framesOf("/cases/1", run([step(0), step(1), step(2)], [1000, 3000]));
  expect(frames.map(({ picture }) => picture?.at(-1))).toEqual(["0", "0", "1"]);
  expect(frames[2]?.picture).toMatch(/^\/api\/cases\/1\/media\/ev_/);
  expect(framesOf("/cases/1", undefined)).toEqual([]);
});

test("the headline says what the page wants right now", () => {
  const asks = step(0, {
    requested: ["full_name", "address", "phone"],
    handedOver: ["address"],
  });
  expect(headlineOf(view({ runs: [run([asks], [])] })).title).toBe("It wants your address.");
  expect(headlineOf(view({ runs: [run([step(0)], [])] })).title).toBe("Step 0.");
  expect(headlineOf(view({ status: "queued", ahead: 1 })).text).toContain("One visit is ahead");
});

test("a long note is never a headline", () => {
  const note = `A parcel firm says a fee is owed. ${"There is a countdown. ".repeat(6)}I press the button`;
  const pressing = step(0, { note, action: "click", target: typed("Release my parcel", "") });
  const live = (one: StepOf) => headlineOf(view({ runs: [run([one], [])] }));
  expect(live(pressing)).toEqual({
    title: "The Double taps “Release my parcel”.",
    text: `${note}.`,
  });
  expect(live(step(0, { note })).title).toBe("The Double is looking round.");
  const wordy = typed("Release my parcel right now, before it goes back", "");
  expect(live(step(0, { note, action: "click", target: wordy })).title).toBe(
    "The Double is looking round.",
  );
});

test("the sky only stays blue when nothing bad happened, and the stages keep count", () => {
  const verdict = { headline: "", claims: [], turningPoint: null, createdAt: 0 };
  expect(moodOf({ verdict: { ...verdict, outcome: "scam" } })).toBe("scam");
  expect(moodOf({ verdict: { ...verdict, outcome: "nothing_bad_this_time" } })).toBe("ordinary");
  expect(stagesDone(view({}))).toBe(0);
  expect(stagesDone(view({ runs: [run([], [])] }))).toBe(2);
});
