import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import { createPuppet } from "@stunt-double/puppet";
import { createRange, issuePass } from "@stunt-double/range";
import { afterAll, expect, test } from "vitest";
import { DoubleClient } from "../doubles/double-client.ts";
import { makePersona } from "../personas/persona.ts";
import { simpleVisitor } from "./training.ts";
import { runVisit, type VisitStep } from "./visit.ts";

const dir = mkdtempSync(join(tmpdir(), "stunt-double-visit-"));
const passSecret = "p".repeat(40);
const site = serve({ fetch: createRange({ passSecret }).fetch, hostname: "127.0.0.1", port: 0 });
afterAll(() => {
  site.close();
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
    allowPrivate: true,
  });
  const double = new DoubleClient({
    address: "http://double.test",
    secret: "s".repeat(40),
    fetch: (url, init) => Promise.resolve(puppet.request(url as URL, init)),
  });
  await double.claim();

  const persona = makePersona({ country: "GB", emailDomain: "example.com" });
  const steps: VisitStep[] = [];
  const { port } = site.address() as AddressInfo;
  const { reason, lastPage, error } = await runVisit({
    double,
    decide: simpleVisitor(),
    persona,
    request: {
      url: `http://127.0.0.1:${port}/parcel-fee/?pass=${issuePass(passSecret)}`,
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
