import type { Overview } from "@stunt-double/shared";

/** What came back: how things are, or why we can’t say. */
export type Asked = Overview | "locked" | "offline";

async function ask(path: string, body?: object): Promise<Asked> {
  const reply = await fetch(
    `/api/owner${path}`,
    body && {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
  ).catch(() => null);
  if (reply?.ok) return (await reply.json()) as Overview;
  return reply?.status === 401 || reply?.status === 403 ? "locked" : "offline";
}

export const overview = () => ask("");
export const enter = (key: string) => ask("/enter", { key });
export const pauseVisits = (paused: boolean) => ask("/pause", { paused });
