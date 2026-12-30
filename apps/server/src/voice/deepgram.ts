/** Reads one line out loud and gives back an MP3. */
export type Speak = (line: string) => Promise<Uint8Array>;

const VOICE = "aura-2-draco-en";
const PATIENCE_MS = 20_000;

/** Speaks through Deepgram. `address` is the one Fly gives, and Fly adds the key. */
export function speakWith(address: string): Speak {
  const url = `${address.replace(/\/$/, "")}/v1/speak?model=${VOICE}&encoding=mp3`;
  return async (line) => {
    const reply = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: line }),
      signal: AbortSignal.timeout(PATIENCE_MS),
    });
    if (!reply.ok) throw new Error(`Deepgram answered with ${reply.status}`);
    return new Uint8Array(await reply.arrayBuffer());
  };
}
