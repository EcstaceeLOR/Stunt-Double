import { expect, test } from "vitest";
import { DoubleLostError } from "../agent/visit.ts";
import { DoubleClient } from "./double-client.ts";

const request = {
  url: "https://parcel-fee.example/",
  device: "phone",
  locale: "en-GB",
  timezone: "Europe/London",
} as const;
const client = (reply: () => Response | Promise<Response>) =>
  new DoubleClient({
    address: "http://puppet--double-1.sprite.internal/",
    secret: "s".repeat(40),
    fetch: () => Promise.resolve(reply()),
  });

test.each<[string, () => Response | Promise<Response>]>([
  ["is gone", () => Promise.reject(new TypeError("fetch failed"))],
  ["refuses", () => Response.json({ error: "forbidden" }, { status: 403 })],
  ["answers with something else", () => new Response("<h1>Hello</h1>")],
  ["leaves things out", () => Response.json({ url: "https://parcel-fee.example/" })],
  ["sends far too much", () => new Response("x".repeat(13_000_000))],
])("a Double that %s is treated as lost", async (_, reply) => {
  await expect(client(reply).visit(request)).rejects.toThrow(DoubleLostError);
});
