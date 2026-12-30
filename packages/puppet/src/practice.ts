import { randomBytes } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { createRange, issuePass } from "@stunt-double/range";
import { practiceAddress, practiceSite } from "@stunt-double/shared/practice";

export interface Practice {
  /** The only address this visit may connect to. */
  only: string;
  /** Where a practice address is really served from. */
  inside: (address: string) => string;
  /** Puts the practice address back wherever the real one would give the trick away. */
  disguise: <T>(seen: T) => T;
}

/** Serves the practice sites on this Double alone, for one visit. */
export async function openPractice(): Promise<Practice> {
  const passSecret = randomBytes(32).toString("hex");
  const server = serve({
    fetch: createRange({ passSecret }).fetch,
    hostname: "127.0.0.1",
    port: 0,
  });
  // It has nothing to finish, so it should not keep the program running either.
  server.unref();
  await once(server, "listening");
  const only = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  const local = new RegExp(`http://${only}/([a-z-]+)/`, "g");
  return {
    only,
    inside(address) {
      const { pathname } = new URL(address);
      return `http://${only}/${practiceSite(address) ?? ""}${pathname}?pass=${issuePass(passSecret)}`;
    },
    disguise: (seen) =>
      JSON.parse(
        JSON.stringify(seen)
          .replaceAll(local, (_, site: string) => practiceAddress(site))
          .replaceAll(/\?pass=[\w.-]+/g, ""),
      ) as typeof seen,
  };
}
