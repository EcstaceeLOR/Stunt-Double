import { CaseView } from "@stunt-double/shared";
import { expect, test } from "vitest";
import { checkLink } from "../links/check-link.ts";
import { newCaseId, newRunId, newSignalId, newStepId } from "../store/ids.ts";
import { type AskRegister, findContacts } from "./contacts.ts";
import { writeReport } from "./report.ts";

const START = Date.UTC(2026, 11, 30, 14, 3, 0);

/** A visit to a page that copies PayPal, by way of a short link made for one person. */
function visit(outcome = "scam", first = "https://go.example.net/t/1?to=ada%40mail.example") {
  const caseId = newCaseId();
  const [one, two, away] = [newStepId(), newStepId(), newStepId()];
  const step = (id: string, index: number, pageUrl: string, requested: string[]) => ({
    ...{ id, index, at: index * 12_000, note: "Went on", action: "type", pageUrl, requested },
    ...{ pageTitle: "Sign in", handedOver: requested, target: null, speaksToAi: false },
    blockedBy: null,
  });
  const at = "https://paypal-secure.top/ada.obi@mail.example/pay?user=ada";
  return CaseView.parse({
    ...{ id: caseId, status: "ready", url: first, failureReason: null, ahead: null, share: null },
    watching: null,
    ...{ createdAt: START, updatedAt: START, link: checkLink(first) },
    runs: [
      {
        ...{ id: newRunId(), attempt: 1, templateVersion: null, persona: null, media: [] },
        ...{ stopReason: "goal_reached", startedAt: START, finishedAt: START + 60_000 },
        stages: [],
        steps: [
          step(one, 0, at, ["full_name", "card_number"]),
          step(two, 1, at, ["card_number", "one_time_code"]),
          // Traps often end on the real site, which has done nothing wrong.
          step(away, 2, "https://www.paypal.com/signin", ["password"]),
        ],
      },
    ],
    signals: [
      ["imitates_brand", "warning", "The address paypal-secure.top is made to look like PayPal."],
      ["certificate", "clear", "Its security certificate is in order."],
    ].map(([kind, state, summary]) => ({
      ...{ id: newSignalId(), stepId: one, kind, state, summary, source: "The address" },
    })),
    verdict: {
      ...{ outcome, headline: "It wanted the code.", turningPoint: two, createdAt: START },
      claims: [{ text: "Claude’s own words", evidence: [one] }],
    },
  });
}

test("a report has only what was recorded, and nothing about the person", () => {
  const report = writeReport(visit());
  expect(report).toMatchObject({
    practice: false,
    subject: "Scam page at paypal-secure[.]top",
    brand: { name: "PayPal", site: "paypal.com" },
  });
  expect(report?.text).toContain("14:03:00  It asked for: Name, Card number");
  expect(report?.text).toContain("14:03:12  It asked for: One-time code\n");
  expect(report?.text).toContain("- The address paypal-secure[.]top is made to look like PayPal.");
  expect(report?.text).toContain("hxxps://go[.]example[.]net/t/1\n");
  expect(report?.text).not.toMatch(/certificate|Password|paypal\.com|Claude/);
  expect(`${report?.text} ${report?.page}`).not.toMatch(/https?:\/\/\S+\s|ada/i);
});

test("there is only a report when it was a scam for certain", () => {
  for (const outcome of ["very_suspicious", "could_not_tell", "nothing_bad_this_time"])
    expect(writeReport(visit(outcome))).toBeNull();
});

const card = (fields: Record<string, string>) => [
  "vcard",
  Object.entries(fields).map(([name, value]) => [name, {}, "text", value]),
];
const REGISTERS: Record<string, unknown> = {
  "ip/203.0.113.9": {
    name: "NET-9",
    entities: [
      {
        roles: ["registrant"],
        vcardArray: card({ fn: "Cheap Hosting" }),
        entities: [{ roles: ["abuse"], vcardArray: card({ email: "abuse@host.example" }) }],
      },
    ],
  },
  "domain/parcel-1.top": {
    entities: [
      {
        roles: ["registrar"],
        vcardArray: card({ fn: "Names Ltd" }),
        entities: [{ roles: ["abuse"], vcardArray: card({ email: "abuse@names.example" }) }],
      },
      { roles: ["registrant"], vcardArray: card({ email: "owner@parcel-1.top" }) },
    ],
  },
};
const ask: AskRegister = (path) =>
  path in REGISTERS ? Promise.resolve(REGISTERS[path]) : Promise.reject(new Error("Not found"));

test("the registers say who can switch a site off", async () => {
  const contacts = findContacts(ask, () => Promise.resolve("203.0.113.9"));
  const host = { role: "host", name: "Cheap Hosting", email: "abuse@host.example" };
  expect(await contacts("www.parcel-1.top")).toEqual([
    host,
    { role: "registrar", name: "Names Ltd", email: "abuse@names.example" },
  ]);
  // Whoever sold github.io can do nothing about one page on it.
  expect(await contacts("parcel.github.io")).toEqual([host]);
});

test("a site that points at our own network is not looked up", async () => {
  const asked: string[] = [];
  const contacts = findContacts(
    (path) => {
      asked.push(path);
      return Promise.reject(new Error("No"));
    },
    () => Promise.resolve(undefined),
  );
  expect(await contacts("parcel-1.top")).toEqual([]);
  expect(asked).toEqual(["domain/parcel-1.top"]);
});
