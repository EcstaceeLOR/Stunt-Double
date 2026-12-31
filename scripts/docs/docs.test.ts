import { createHash } from "node:crypto";
import { existsSync, globSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { OUTSIDE_SERVICES } from "@stunt-double/shared/outside";
import { DOUBLE_NAME_PREFIX, HOME, TEMPLATE } from "@stunt-double/shared/sprites";
import { expect, test } from "vitest";
import { COPY, MANAGE } from "../fly/hand-over.ts";
import { networkRules } from "../fly/set-up-template.ts";

const root = join(import.meta.dirname, "../..");
const pages = ["README.md", "SECURITY.md", ...globSync("docs/*.md", { cwd: root })];
const read = (path: string) => readFileSync(join(root, path), "utf8");

/** Every link to something in this repository, with its words. */
const links = pages.flatMap((page) =>
  [...read(page).matchAll(/\[([^\]]+)\]\((?!https?:|#|mailto:)([^)#\s]+)[^)]*\)/g)].map(
    ([, words = "", target = ""]) => ({ page, words, path: join(dirname(page), target) }),
  ),
);

test("nothing in the guides leads to a page or a file that is gone", () => {
  expect(links.length).toBeGreaterThan(30);
  expect(links.filter(({ path }) => !existsSync(join(root, path)))).toEqual([]);
});

test("every protection in the threat model is still proved by the test it names", () => {
  const proofs = links.filter(
    ({ page, path }) => page.endsWith("threat-model.md") && path.endsWith(".ts"),
  );
  expect(proofs.length).toBeGreaterThan(30);
  expect(proofs.filter(({ words, path }) => !read(path).includes(words))).toEqual([]);
});

test("the threat model was read again after the network, the tokens or the services changed", () => {
  const rules = {
    network: networkRules(["https://home.example"]),
    tokens: [COPY, MANAGE],
    names: [HOME, TEMPLATE, DOUBLE_NAME_PREFIX],
    outside: OUTSIDE_SERVICES.map(({ name, reachedAt }) => [name, reachedAt]),
  };
  const now = createHash("sha256").update(JSON.stringify(rules)).digest("hex").slice(0, 12);
  const [, reviewed] = /^Reviewed for: `(\w+)`$/m.exec(read("docs/threat-model.md")) ?? [];
  expect(reviewed, `Read docs/threat-model.md again, then put ${now} in its last line`).toBe(now);
});
