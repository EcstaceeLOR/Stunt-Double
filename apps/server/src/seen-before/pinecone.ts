import { z } from "zod";
import { VECTOR_SIZE } from "./fingerprint.ts";

/** Finds the fingerprints nearest to another one, without reading all of them. */
export interface ScamIndex {
  add: (prints: { id: string; values: number[] }[], practice: boolean) => Promise<void>;
  near: (values: number[], practice: boolean) => Promise<string[]>;
  remove: (ids: string[], practice: boolean) => Promise<void>;
}

const NAME = "stunt-double-scams";
const NEAREST = 50;
const PATIENCE_MS = 8000;
const Described = z.object({
  dimension: z.number(),
  status: z.object({ ready: z.boolean() }),
});
const Matches = z.object({ matches: z.array(z.object({ id: z.string() })) });

/**
 * A Pinecone index with nothing in it but numbers and made-up names. `address` is the one Fly
 * gives, and Fly adds the key. Null while Pinecone is still making the index.
 */
export async function openPinecone(
  address: string,
  send: typeof fetch = fetch,
): Promise<ScamIndex | null> {
  const ask = async (path: string, body?: object): Promise<Response> =>
    send(`${address.replace(/\/$/, "")}/${path}`, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", "x-pinecone-api-version": "2025-10" },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(PATIENCE_MS),
    });
  const must = async (path: string, body?: object): Promise<unknown> => {
    const reply = await ask(path, body);
    if (!reply.ok) throw new Error(`Pinecone answered ${reply.status}`);
    return reply.json();
  };

  const found = await ask(`indexes/${NAME}`);
  if (found.status === 404) {
    // The only place that Pinecone's free plan has.
    const spec = { serverless: { cloud: "aws", region: "us-east-1" } };
    await must("indexes", { name: NAME, dimension: VECTOR_SIZE, metric: "cosine", spec });
    return null;
  }
  if (!found.ok) throw new Error(`Pinecone answered ${found.status}`);
  const { dimension, status } = Described.parse(await found.json());
  if (dimension !== VECTOR_SIZE)
    throw new Error(`The index ${NAME} was made for something else. Delete it at Pinecone.`);
  if (!status.ready) return null;

  const namespace = (practice: boolean) => (practice ? "practice" : "real");
  return {
    async add(vectors, practice) {
      await must(`indexes/${NAME}/vectors/upsert`, { vectors, namespace: namespace(practice) });
    },
    async near(vector, practice) {
      const answer = await must(`indexes/${NAME}/query`, {
        vector,
        topK: NEAREST,
        namespace: namespace(practice),
      });
      return Matches.parse(answer).matches.map(({ id }) => id);
    },
    async remove(ids, practice) {
      await must(`indexes/${NAME}/vectors/delete`, { ids, namespace: namespace(practice) });
    },
  };
}
