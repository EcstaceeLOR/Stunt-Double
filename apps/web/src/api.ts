import type {
  CaseView,
  Clip,
  MyVisits,
  Proof,
  Share,
  SharedVisit,
  Takedown,
} from "@stunt-double/shared";

export type Sent =
  | { to: "case"; id: string }
  /** The message has more than one link, so someone has to say which. */
  | { to: "choose"; links: string[] }
  /** `visit` is one that is still going on, and in the way. */
  | { to: "problem"; message: string; visit?: string; signIn?: boolean };

const OFFLINE = "We can’t reach Stunt Double. Check your connection and try again.";

const post = (path: string, body?: object): Promise<Response> =>
  fetch(`/api${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

export const send = (text: string, link?: string): Promise<Sent> =>
  start("/cases", { text, ...(link ? { link } : {}) });
/** Another Double goes, with a mailbox that works. */
export const keepWatching = (id: string): Promise<Sent> => start(`/cases/${id}/watch`);
export const stopWatching = (id: string): Promise<boolean> => remove(`/cases/${id}/watch`);

async function start(path: string, what?: object): Promise<Sent> {
  try {
    const reply = await post(path, what);
    const said = (await reply.json()) as {
      id?: string;
      choose?: string[];
      message?: string;
      case?: string;
      error?: string;
    };
    if (said.id) return { to: "case", id: said.id };
    if (said.choose) return { to: "choose", links: said.choose };
    if (reply.status === 400)
      return { to: "problem", message: "That’s too long. Paste only the part with the link." };
    return {
      to: "problem",
      message: said.message ?? "That didn’t work. Try again in a minute.",
      ...(said.case ? { visit: said.case } : {}),
      ...(said.error === "sign_in" ? { signIn: true } : {}),
    };
  } catch {
    return { to: "problem", message: OFFLINE };
  }
}

/** Has the message in a screenshot copied out. */
export async function readScreenshot(jpeg: Blob): Promise<{ text: string } | { problem: string }> {
  try {
    const reply = await fetch("/api/pictures/read", {
      method: "POST",
      headers: { "content-type": "image/jpeg" },
      body: jpeg,
    });
    const said = (await reply.json()) as { text?: string; message?: string };
    if (said.text) return { text: said.text };
    return { problem: said.message ?? "We couldn’t read that picture. Paste the link instead." };
  } catch {
    return { problem: OFFLINE };
  }
}

const get = async <T>(path: string): Promise<T | null> => {
  const reply = await fetch(`/api${path}`).catch(() => null);
  return reply?.ok ? ((await reply.json()) as T) : null;
};
export const getCase = (id: string) => get<CaseView>(`/cases/${id}`);
export const getReport = (id: string) => get<Takedown>(`/cases/${id}/report`);
/** The evidence file for a bank or the police, and whether one can be made at all. */
export const getProof = (id: string) => get<Proof>(`/cases/${id}/proof`);
export async function makeProof(id: string): Promise<Proof | null> {
  const reply = await post(`/cases/${id}/proof`).catch(() => null);
  return reply?.ok ? ((await reply.json()) as Proof) : null;
}
export const takeBackProof = (id: string): Promise<boolean> => remove(`/cases/${id}/proof`);
export const sharedVisit = (from: string) => get<SharedVisit>(from);
/** Nobody waits longer than this for a voice. The device has one too. */
const VOICE_MS = 8000;
/** The voice of a film, if it has one. `visit` is where the visit itself is. */
export const voiceOf = async (visit: string): Promise<Clip[]> =>
  (await Promise.race([
    get<Clip[]>(`${visit}/voice`),
    new Promise<null>((resolve) => setTimeout(resolve, VOICE_MS, null)),
  ])) ?? [];
export const myVisits = () => get<MyVisits>("/visits");

export async function makeShare(id: string, days: number): Promise<Share | null> {
  const reply = await post(`/cases/${id}/share`, { days }).catch(() => null);
  return reply?.ok ? ((await reply.json()) as Share) : null;
}
const remove = async (path: string): Promise<boolean> =>
  (await fetch(`/api${path}`, { method: "DELETE" }).catch(() => null))?.ok ?? false;
export const deleteVisit = (id: string): Promise<boolean> => remove(`/cases/${id}`);
export const stopShare = (id: string): Promise<boolean> => remove(`/cases/${id}/share`);

/** Whether there is a way to sign in here, and who is. */
export interface Me {
  signIn: boolean;
  email: string | null;
}
/** Where emails can be forwarded to, if anywhere. */
export const mailAddress = async (): Promise<string | null> =>
  (await get<{ address: string | null }>("/mail"))?.address ?? null;
/** The services that this site does without. Not knowing counts as none, so nothing is hidden. */
export const servicesLeftOut = async (): Promise<string[]> =>
  (await get<{ services: string[] }>("/left-out"))?.services ?? [];
export const whoAmI = () => get<Me>("/account");
/** `next` is where to sign out as well. */
type Left = { next: string | null } | null;
export async function signOut(): Promise<Left> {
  const reply = await post("/account/leave").catch(() => null);
  return reply?.ok ? ((await reply.json()) as Left) : null;
}
export async function deleteAccount(): Promise<Left> {
  const reply = await fetch("/api/account", { method: "DELETE" }).catch(() => null);
  return reply?.ok ? ((await reply.json()) as Left) : null;
}
export const deleteVisits = (): Promise<boolean> => remove("/visits");

export const act = (id: string, what: "confirm" | "cancel"): Promise<unknown> =>
  post(`/cases/${id}/${what}`).catch(() => undefined);

const RETRY_MS = 3000;
const FINAL = new Set<CaseView["status"]>(["ready", "failed", "cancelled"]);
export const isOver = (view: CaseView): boolean => FINAL.has(view.status);

export interface Watcher {
  onView: (view: CaseView) => void;
  onMissing: () => void;
  /** Whether we are still hearing about it. */
  onLine: (online: boolean) => void;
}

/** Follows a case until it is over. A lost connection is picked up again where things stand now. */
export function watchCase(id: string, { onView, onMissing, onLine }: Watcher): () => void {
  let stopped = false;
  let source: EventSource | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const listen = (): void => {
    source = new EventSource(`/api/cases/${id}/live`);
    source.onmessage = ({ data }: MessageEvent<string>) => {
      const view = JSON.parse(data) as CaseView;
      if (isOver(view)) source?.close();
      onLine(true);
      onView(view);
    };
    source.onerror = () => {
      if (stopped) return;
      onLine(false);
      // The browser reconnects by itself, unless it was given an answer it can’t use.
      if (source?.readyState !== EventSource.CLOSED) return;
      fetch(`/api/cases/${id}`)
        .then(({ status }) => status === 404)
        .catch(() => false)
        .then((missing) => {
          if (stopped) return;
          if (missing) onMissing();
          else retry = setTimeout(listen, RETRY_MS);
        }, onMissing);
    };
  };
  listen();
  return () => {
    stopped = true;
    clearTimeout(retry);
    source?.close();
  };
}
