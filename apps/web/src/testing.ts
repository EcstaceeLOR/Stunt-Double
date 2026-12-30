import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import { chromium, type Browser, type BrowserContextOptions, type Page } from "playwright-core";
import { build } from "vite";
import { LocalDoubles } from "../../../scripts/practice/local-doubles.ts";
import { simpleVisitor } from "../../server/src/agent/habits.ts";
import { assemble, type Parts } from "../../server/src/assemble.ts";
import { plainVerdict } from "../../server/src/verdict/rules.ts";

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
      const context = await browser.newContext({ colorScheme: "light", ...options });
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
