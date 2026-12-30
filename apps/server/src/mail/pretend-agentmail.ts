import { randomBytes } from "node:crypto";

interface Inbox {
  inbox_id: string;
  email: string;
  client_id: string;
}

/** An email the way AgentMail tells it. */
export interface PretendMail {
  message_id: string;
  from: string;
  to: string[];
  labels: string[];
  created_at: string;
  [more: string]: unknown;
}

const json = (body: unknown, status = 200) => Response.json(body, { status });

/** AgentMail as its documentation describes it, for tests. Every email it is given stays here. */
export class PretendAgentMail {
  readonly inboxes = new Map<string, Inbox>();
  readonly mails = new Map<string, PretendMail>();
  readonly webhooks: { url: string; inbox_ids?: string[] }[] = [];
  readonly answers: { to: string[]; text: string; html: string; in_reply_to: string }[] = [];
  readonly pictures = new Map<string, Uint8Array>();
  /** What was asked of it, such as `GET /v0/inboxes`. */
  readonly asked: string[] = [];
  readonly #keys = new Set<string>();

  /** Somebody writes to an address here. It’s an ordinary, proven sender unless told otherwise. */
  arrives(to: string, mail: Partial<PretendMail>): string {
    const id = `<${randomBytes(6).toString("hex")}@mail.example>`;
    this.mails.set(id, {
      message_id: id,
      from: "Ada Smith <ada@example.org>",
      to: [to],
      labels: ["received", "unread"],
      created_at: new Date().toISOString(),
      authentication_results: { dkim: "pass", dkim_domain: "example.org", dmarc: "pass" },
      ...mail,
    });
    return id;
  }

  readonly send: typeof fetch = (input, init) => Promise.resolve(this.#reply(input, init));

  #reply(input: Parameters<typeof fetch>[0], init?: RequestInit): Response {
    const url = new URL(input instanceof Request ? input.url : input);
    const method = init?.method ?? "GET";
    const body = (typeof init?.body === "string" ? JSON.parse(init.body) : {}) as Record<
      string,
      unknown
    >;
    this.asked.push(`${method} ${decodeURIComponent(url.pathname)}`);
    const picture = this.pictures.get(url.pathname);
    if (picture) return new Response(new Uint8Array(picture));

    const parts = url.pathname.split("/").map((part) => decodeURIComponent(part));
    const [, , kind = "", inboxId = "", , mailId = "", what, fileId] = parts;
    if (kind === "webhooks") {
      this.webhooks.push(body as { url: string });
      return json({ webhook_id: "1" });
    }
    if (kind !== "inboxes") return json({ name: "NotFound" }, 404);
    if (!inboxId) return this.#inboxes(method, body);
    const inbox = this.inboxes.get(inboxId);
    if (!inbox) return json({ name: "NotFound" }, 404);
    if (!url.pathname.includes("/messages")) {
      if (method === "DELETE") this.inboxes.delete(inboxId);
      return method === "DELETE" ? new Response(null, { status: 202 }) : json(inbox);
    }
    if (!mailId) {
      const all = url.searchParams.get("include_unauthenticated") === "true";
      const spam = url.searchParams.get("include_spam") === "true";
      const messages = [...this.mails.values()]
        .filter(
          ({ to, from }) => to.some((name) => name.includes(inbox.email)) || from === inbox.email,
        )
        .filter(({ labels }) => all || !labels.includes("unauthenticated"))
        .filter(({ labels }) => spam || !labels.includes("spam"));
      return json({ count: messages.length, messages });
    }
    const mail = this.mails.get(mailId);
    if (!mail) return json({ name: "NotFound" }, 404);
    if (what === "attachments")
      return json({ attachment_id: fileId, download_url: `${url.origin}/${fileId ?? ""}` });
    if (what === "reply") {
      const key = new Headers(init?.headers).get("idempotency-key") ?? "";
      if (this.#keys.has(key)) return json({ name: "Conflict" }, 409);
      this.#keys.add(key);
      const answer = body as { to: string[]; text: string; html: string };
      this.answers.push({ ...answer, in_reply_to: mailId });
      const labels = ["sent"];
      const id = this.arrives("", { ...answer, from: inbox.email, labels });
      return json({ message_id: id, thread_id: "1" });
    }
    if (method === "DELETE") this.mails.delete(mailId);
    return json(mail);
  }

  #inboxes(method: string, body: Record<string, unknown>): Response {
    if (method === "GET") return json({ count: 0, inboxes: [...this.inboxes.values()] });
    const clientId = String(body["client_id"]);
    const before = [...this.inboxes.values()].find((inbox) => inbox.client_id === clientId);
    if (before) return json(before);
    const name = typeof body["username"] === "string" ? body["username"] : clientId;
    const email = `${name}@agentmail.to`;
    const made = { inbox_id: email, email, client_id: clientId };
    this.inboxes.set(email, made);
    return json(made);
  }
}
