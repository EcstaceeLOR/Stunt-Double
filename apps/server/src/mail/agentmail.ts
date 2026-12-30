import { createHash } from "node:crypto";
import { PRODUCT_NAME } from "@stunt-double/shared/product";
import { z } from "zod";

export interface MailFile {
  id: string;
  name: string;
  type: string;
  bytes: number;
}

/** An email the way the mail service hands it over. Everything in it was written by a stranger. */
export interface Letter {
  id: string;
  at: number;
  from: string;
  /** Everyone it was openly sent to. */
  to: string[];
  subject: string;
  text: string;
  html: string;
  /** Without what it quotes. */
  newText: string;
  headers: Record<string, string>;
  /** The emails that it answers. */
  answers: string[];
  files: MailFile[];
  /** What the mail service found out about the sender. */
  checks: { dkim?: string; dkimDomain?: string; dmarc?: string; passedOnBy?: string };
}

export interface OutgoingMail {
  to: string;
  text: string;
  html: string;
}

export interface Mailbox {
  address: string;
  /** Oldest first. The ones we sent are in here too. */
  list: () => Promise<{ id: string; at: number; sent: boolean }[]>;
  read: (id: string) => Promise<Letter | null>;
  file: (letter: string, file: string) => Promise<Uint8Array>;
  /** Gives back what the answer is called, or null if this one was answered before. */
  answer: (letter: string, mail: OutgoingMail) => Promise<string | null>;
  remove: (letter: string) => Promise<void>;
}

/** A company that runs mailboxes for programs. */
export interface PostOffice {
  /** The mailbox that people forward emails to. It’s made the first time. */
  front: () => Promise<Mailbox>;
}

const PATIENCE_MS = 15_000;
/** What fits into one question to the model, and far more than a screenshot needs. */
export const MOST_BYTES = 3_500_000;

const Inbox = z.object({ inbox_id: z.string(), email: z.email() });
const When = z.iso.datetime({ offset: true }).transform((text) => Date.parse(text));
const Listed = z.object({
  messages: z.array(
    z.object({ message_id: z.string(), labels: z.array(z.string()), created_at: When }),
  ),
});
const Words = z
  .string()
  .nullish()
  .transform((text) => text ?? "");
const Names = z
  .array(z.string())
  .nullish()
  .transform((names) => names ?? []);
const Message = z.object({
  message_id: z.string(),
  created_at: When,
  from: Words,
  to: Names,
  cc: Names,
  subject: Words,
  text: Words,
  html: Words,
  extracted_text: Words,
  headers: z.record(z.string(), z.string()).nullish(),
  in_reply_to: z.string().nullish(),
  references: Names,
  attachments: z
    .array(
      z.object({
        attachment_id: z.string(),
        filename: Words,
        content_type: Words,
        size: z.number(),
      }),
    )
    .nullish(),
  authentication_results: z
    .object({
      dkim: z.string(),
      dkim_domain: z.string(),
      dmarc: z.string(),
      arc_sealer: z.string(),
    })
    .partial()
    .nullish(),
});

/** AgentMail, at the address Fly gives. Fly adds the key, so it is never here. */
export function openAgentMail(
  address: string,
  { site, send = fetch }: { site: string; send?: typeof fetch },
): PostOffice {
  const ask = (
    method: string,
    path: string,
    body?: object,
    headers: Record<string, string> = {},
  ): Promise<Response> =>
    send(`${address.replace(/\/$/, "")}/v0/${path}`, {
      method,
      headers: { ...headers, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(PATIENCE_MS),
    });
  const must = async (method: string, path: string, body?: object): Promise<unknown> => {
    const reply = await ask(method, path, body);
    if (!reply.ok) throw new Error(`AgentMail answered ${reply.status} to ${method} ${path}`);
    return reply.json();
  };
  /** The same every time for the same site, so asking twice never makes a second one. */
  const mark = createHash("sha256").update(site).digest("hex").slice(0, 6);

  const mailbox = ({ inbox_id: id, email }: z.infer<typeof Inbox>): Mailbox => {
    const base = `inboxes/${encodeURIComponent(id)}/messages`;
    const at = (letter: string) => `${base}/${encodeURIComponent(letter)}`;
    return {
      address: email,
      async list() {
        // Forwarded scams look like spam, because they are.
        const found = await must("GET", `${base}?limit=50&ascending=true&include_spam=true`);
        return Listed.parse(found).messages.map((message) => ({
          id: message.message_id,
          at: message.created_at,
          sent: message.labels.includes("sent"),
        }));
      },
      async read(letter) {
        const reply = await ask("GET", at(letter));
        if (reply.status === 404) return null;
        if (!reply.ok) throw new Error(`AgentMail answered ${reply.status} for an email`);
        return toLetter(Message.parse(await reply.json()));
      },
      async file(letter, file) {
        const found = await must("GET", `${at(letter)}/attachments/${encodeURIComponent(file)}`);
        const { download_url: url } = z
          .object({ download_url: z.url({ protocol: /^https$/ }) })
          .parse(found);
        const reply = await send(url, { signal: AbortSignal.timeout(PATIENCE_MS) });
        if (!reply.ok) throw new Error(`AgentMail answered ${reply.status} for a picture`);
        const bytes = new Uint8Array(await reply.arrayBuffer());
        if (bytes.byteLength > MOST_BYTES) throw new Error("The picture is too big");
        return bytes;
      },
      async answer(letter, { to, text, html }) {
        // Always to a named address. Otherwise it would go wherever the email asks for answers.
        const body = { to: [to], text, html };
        const key = createHash("sha256").update(`answer ${letter}`).digest("hex");
        const reply = await ask("POST", `${at(letter)}/reply`, body, { "idempotency-key": key });
        if (reply.status === 409) return null;
        if (!reply.ok) throw new Error(`AgentMail answered ${reply.status} to our answer`);
        return z.object({ message_id: z.string() }).parse(await reply.json()).message_id;
      },
      async remove(letter) {
        const reply = await ask("DELETE", at(letter));
        if (!reply.ok && reply.status !== 404)
          throw new Error(`AgentMail answered ${reply.status} instead of deleting an email`);
      },
    };
  };

  return {
    async front() {
      const inbox = Inbox.parse(
        await must("POST", "inboxes", {
          client_id: `stunt-double-front-${mark}`,
          username: `stunt-double-${mark}`,
          display_name: PRODUCT_NAME,
        }),
      );
      // It only says that something has come. What it is, we go and read ourselves.
      if (site.startsWith("https:"))
        await must("POST", "webhooks", {
          client_id: `stunt-double-bell-${mark}`,
          url: `${site}/api/mail`,
          event_types: ["message.received", "message.received.spam"],
          inbox_ids: [inbox.inbox_id],
        });
      return mailbox(inbox);
    },
  };
}

function toLetter(message: z.infer<typeof Message>): Letter {
  const checks = message.authentication_results ?? {};
  return {
    id: message.message_id,
    at: message.created_at,
    from: message.from,
    to: [...message.to, ...message.cc],
    subject: message.subject,
    text: message.text,
    html: message.html,
    newText: message.extracted_text,
    headers: Object.fromEntries(
      Object.entries(message.headers ?? {}).map(([name, value]) => [name.toLowerCase(), value]),
    ),
    answers: [...(message.in_reply_to ? [message.in_reply_to] : []), ...message.references],
    files: (message.attachments ?? []).map((file) => ({
      id: file.attachment_id,
      name: file.filename,
      type: file.content_type.toLowerCase(),
      bytes: file.size,
    })),
    checks: {
      ...(checks.dkim ? { dkim: checks.dkim } : {}),
      ...(checks.dkim_domain ? { dkimDomain: checks.dkim_domain } : {}),
      ...(checks.dmarc ? { dmarc: checks.dmarc } : {}),
      ...(checks.arc_sealer ? { passedOnBy: checks.arc_sealer } : {}),
    },
  };
}
