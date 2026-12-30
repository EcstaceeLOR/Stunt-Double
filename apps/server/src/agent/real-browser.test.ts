import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPuppet } from "@stunt-double/puppet";
import { practiceAddress } from "@stunt-double/shared/practice";
import { afterAll, expect, test } from "vitest";
import { DoubleClient } from "../doubles/double-client.ts";
import { makePersona } from "../personas/persona.ts";
import { simpleVisitor } from "./habits.ts";
import { runVisit, type VisitStep } from "./visit.ts";

const dir = mkdtempSync(join(tmpdir(), "stunt-double-visit-"));
afterAll(() => {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Windows holds on to a video for a moment. It is only a temporary folder.
  }
});

test("a real browser goes through the parcel scam and comes back with the evidence", async () => {
  const puppet = createPuppet({
    dir,
    browser: process.env["PUPPET_BROWSER"] ?? "chromium",
    // GitHub’s Linux machines do not allow Chromium to build its own sandbox.
    sandbox: process.env["CI"] === undefined,
  });
  const double = new DoubleClient({
    address: "http://double.test",
    secret: "s".repeat(40),
    fetch: (url, init) => Promise.resolve(puppet.request(url, init)),
  });
  await double.claim();

  const persona = makePersona({ country: "GB", emailDomain: "example.com" });
  const steps: VisitStep[] = [];
  const { reason, lastPage, error } = await runVisit({
    double,
    decide: simpleVisitor(),
    persona,
    request: {
      url: practiceAddress("parcel-fee"),
      device: "phone",
      locale: persona.locale,
      timezone: persona.timezone,
    },
    limits: { steps: 25, seconds: 100 },
    onStep: (step) => steps.push(step),
  });

  expect(error).toBeNull();
  expect(reason).toBe("goal_reached");
  expect(lastPage?.text).toContain("Your parcel will arrive tomorrow");
  // The practice sites are inside the Double, and nothing it reports gives that away.
  expect(lastPage?.url).toMatch(/^https:\/\/parcel-fee\.example\.com\/\w+$/);
  expect(JSON.stringify([steps, lastPage?.events])).not.toContain("127.0.0.1");
  expect(new Set(steps.flatMap((s) => s.handedOver))).toEqual(
    new Set([
      ...["full_name", "address", "phone"],
      ...["card_number", "card_expiry", "card_security_code", "one_time_code"],
    ]),
  );

  const { events, recordings } = await double.finish();
  expect(recordings).toHaveLength(1);
  expect(events.flatMap((e) => (e.type === "sent" ? e.fields : []))).toEqual(
    expect.arrayContaining(["card_number", "one_time_code"]),
  );
}, 120_000);
