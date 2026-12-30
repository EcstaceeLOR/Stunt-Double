/**
 * Sends an alert to a chat room. Slack reads `text` and Discord reads `content`, so an address from
 * either works. The text is written by us and says nothing about anyone’s visit.
 */
export const tellAt =
  (address: URL) =>
  async (text: string): Promise<void> => {
    const said = `Stunt Double needs attention. ${text}`;
    const reply = await fetch(address, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: said, content: said }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!reply.ok) throw new Error(`The chat room answered with ${reply.status}`);
  };
