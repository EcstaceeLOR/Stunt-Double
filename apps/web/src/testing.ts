import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import type { AxeResults, RunOptions } from "axe-core";
import { chromium, type Browser, type BrowserContextOptions, type Page } from "playwright-core";
import { build } from "vite";
import { LocalDoubles } from "../../../scripts/practice/local-doubles.ts";
import { simpleVisitor } from "../../server/src/agent/habits.ts";
import { assemble, type Parts } from "../../server/src/assemble.ts";
import { openBox } from "../../server/src/proof/box.ts";
import { PretendBox } from "../../server/src/proof/pretend-box.ts";
import { plainVerdict } from "../../server/src/verdict/rules.ts";

/** A QR code for https://parcel-fee.example.com/ */
export const QR_CODE =
  "iVBORw0KGgoAAAANSUhEUgAAAFcAAABXCAYAAABxyNlsAAAAAklEQVR4AewaftIAAALhSURBVO3BQY4kNxIAQXei/v9lX13ixkZONoqaFUAz+wfXEYvrmMV1zOI6ZnEds7iO+fADlW+rGCqjYkdlVLyhMiqGyrdV7CyuYxbXMR/+QMVvqexU7KjsqIyKb6j4LZUni+uYxXXMh5dUnlQ8URkVo2Ko7KjsVIyKN1SeVLyxuI5ZXMd8+I+rGCqj4m9bXMcsrmM+/B9QGRWjYqjsqOyojIq/YXEds7iO+fBSxTdUDJU3KobKqBgqb1R82+I6ZnEd8+EPqHybyqgYKqPiJJWTFtcxi+uYDz+oOKnijYonKk8q/i2L65jFdcyHH6i8UbGjMiqGyqj4hoqhMlRGxY7Kk4qhMip2Ftcxi+uYDy9VvFHxRsVQGRU7FU8qdlRGxROVUfFkcR2zuI758AcqdlRGxY7KqNhROUllVIyKoTIqdireWFzHLK5j7B88UBkVv6UyKobKN1TsqIyKoTIqhspOxRuL65jFdcyHl1RGxROVUTFU/gaVHZVRMVSGyk7FzuI6ZnEd8+GwiicVb6iMiqEyKkbFUHmjYkflyeI6ZnEd8+Glih2V31LZqRgqTyqGyqgYFTsqOyo7FU8W1zGL65gPP1AZFTsqOxU7KqNiR2Wn4onKGypPKnZURsXO4jpmcR3z4QcVOyqjYkflDZVRMVRGxVAZFU9U3lD5hsV1zOI65sNLFU8qnqiMiicqTyqGyqh4ojIqhsqoGCpPFtcxi+uYDz9Q+baKUTFUdiqGyqj4LZVR8YbKG4vrmMV1zIc/UPFbKk8qdlTeUHlS8UbFjsqTxXXM4jrmw0sqTyp+S2WnYkdlVAyVofKGyqgYKm8srmMW1zEf/hKV31IZFTsVQ2WnYqjsqPzW4jpmcR3z4T+oYkdlVPxWxVDZqXiyuI5ZXMd8eKnipIonKjsVOxXfUPHG4jpmcR3z4Q+onFRxksqoGCo7KjsqOxU7i+uYxXWM/YPriMV1zOI6ZnEds7iOWVzH/A9eJXfKKDkdzwAAAABJRU5ErkJggg==";

const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

/** What the automatic checks object to, with the place it was found. */
export async function objections(page: Page): Promise<string[]> {
  await page.evaluate(axe);
  const { violations } = await page.evaluate(
    (options: RunOptions) =>
      (globalThis as unknown as { axe: { run: (o: RunOptions) => Promise<AxeResults> } }).axe.run(
        options,
      ),
    { runOnly: { type: "tag", values: RULES }, resultTypes: ["violations"] } satisfies RunOptions,
  );
  return violations.flatMap(({ id, help, nodes }) =>
    nodes.map(({ target }) => `${page.url()} ${id}: ${help} (${target.join(" ")})`),
  );
}

/** Texts and controls that lie on top of each other, out of those that are found. */
export const collisions = (page: Page, selector: string): Promise<string[]> =>
  page.evaluate((wanted) => {
    const found = [...document.querySelectorAll<HTMLElement>(wanted)].map((one) => ({
      one,
      name: (one.textContent || one.className).slice(0, 30),
      box: one.getBoundingClientRect(),
    }));
    return found.flatMap((a, n) =>
      found.slice(n + 1).flatMap((b) => {
        if (a.one.contains(b.one) || b.one.contains(a.one)) return [];
        const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        return across > 3 && down > 5 ? [`${a.name} and ${b.name}`] : [];
      }),
    );
  }, selector);

export interface Site {
  address: string;
  /** The link that opens the owner’s page. */
  ownerLink: string;
  browser: Browser;
  open: (options?: BrowserContextOptions) => Promise<{ page: Page; problems: string[] }>;
  close: () => Promise<void>;
}

/**
 * The built pages behind the real server, so its rules about what a page may load are tested too.
 * Doubles are browsers on this computer that can only reach the practice sites.
 */
export async function openSite(parts: Partial<Parts> = {}): Promise<Site> {
  const folder = mkdtempSync(join(tmpdir(), "stunt-double-web-"));
  const webDir = join(folder, "web");
  await build({
    root: join(import.meta.dirname, ".."),
    logLevel: "error",
    build: { outDir: webDir, emptyOutDir: true },
  });
  const doubles = new LocalDoubles();
  const quiet = () => undefined;
  const box = openBox("https://gateway.example/box", new PretendBox().send);
  const stuntDouble = assemble({
    dataDir: join(folder, "data"),
    webDir,
    doubles,
    atOnce: 1,
    emailDomain: "example.com",
    dailyBudgetUsd: 1,
    // Every page in a test has its own cookie, but they all come from this computer.
    limits: { networkPerHour: 1000 },
    runLimits: { steps: 25, seconds: 120 },
    log: { debug: quiet, info: quiet, warn: quiet, error: quiet },
    decideFor: () => simpleVisitor(),
    judge: (facts) => Promise.resolve(plainVerdict(facts)),
    lookUp: () => Promise.resolve([]),
    findBox: () => Promise.resolve(box),
    ...parts,
  });
  const server = serve({ fetch: stuntDouble.app.fetch, hostname: "127.0.0.1", port: 0 });
  await new Promise((resolve) => server.once("listening", resolve));
  await stuntDouble.start();
  const browser = await chromium.launch({
    channel: process.env["PUPPET_BROWSER"] ?? "chromium",
    // GitHub’s Linux machines do not allow Chromium to build its own sandbox.
    chromiumSandbox: process.env["CI"] === undefined,
  });
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  return {
    address,
    ownerLink: `${address}owner#${readFileSync(join(folder, "data/owner-key"), "utf8")}`,
    browser,
    async open(options = {}) {
      const context = await browser.newContext({
        colorScheme: "light",
        // It would get between the page and what a test answers for the server.
        serviceWorkers: "block",
        ...options,
      });
      const page = await context.newPage();
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") problems.push(message.text());
      });
      await page.goto(address);
      await page.locator("h1").waitFor();
      return { page, problems };
    },
    async close() {
      await browser.close();
      server.close();
      stuntDouble.close();
      rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}
