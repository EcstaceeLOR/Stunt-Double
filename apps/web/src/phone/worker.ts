/** What sits between the phone and the page: see public/sw.js. */
export const startWorker = (): void => {
  if ("serviceWorker" in navigator)
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
};

const INBOX = "shared-in";

export interface SharedIn {
  text: string;
  picture: File | null;
}

/** What the phone's share menu sent us, if that is why the page was opened. It is read only once. */
export async function takeShared(): Promise<SharedIn | null> {
  if (!new URLSearchParams(location.search).has("shared") || !("caches" in window)) return null;
  history.replaceState(null, "", "/");
  const inbox = await caches.open(INBOX);
  const [text, picture] = await Promise.all([
    inbox.match("/shared-in/text").then((found) => found?.text()),
    inbox.match("/shared-in/picture").then((found) => found?.blob()),
  ]);
  await caches.delete(INBOX);
  if (!text && !picture) return null;
  return {
    text: text ?? "",
    picture: picture ? new File([picture], "shared", { type: picture.type }) : null,
  };
}

const CAN_TELL = "Notification" in window && "PushManager" in window;
/** Whether there is any point in offering it. */
export const canTell = (): boolean => CAN_TELL && Notification.permission !== "denied";

/** Asks the browser for an address that notifications can be sent to. */
export async function subscribeHere(): Promise<string | null> {
  try {
    if ((await Notification.requestPermission()) !== "granted") return null;
    const worker = await navigator.serviceWorker.ready;
    const key = await fetch("/api/notices/key").then((reply) => reply.text());
    const subscribe = () =>
      worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const { endpoint } = await subscribe().catch(async () => {
      // There may be an old one left, made for a key that we no longer have.
      await (await worker.pushManager.getSubscription())?.unsubscribe();
      return subscribe();
    });
    return endpoint;
  } catch {
    return null;
  }
}

/** Has us tell this browser when the visit is over. */
export async function tellMe(id: string): Promise<boolean> {
  const endpoint = await subscribeHere();
  if (!endpoint) return false;
  try {
    const reply = await fetch(`/api/cases/${id}/notice`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ endpoint }),
    });
    return reply.ok;
  } catch {
    return false;
  }
}

interface InstallEvent extends Event {
  prompt: () => Promise<unknown>;
}
let waiting: InstallEvent | undefined;
const listeners = new Set<() => void>();
addEventListener("beforeinstallprompt", (event) => {
  // The browser would show its own banner in the middle of something else.
  event.preventDefault();
  waiting = event as InstallEvent;
  for (const listener of listeners) listener();
});

export const canInstall = {
  watch: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  now: (): boolean => waiting !== undefined,
};
export async function install(): Promise<void> {
  const event = waiting;
  waiting = undefined;
  await event?.prompt();
  for (const listener of listeners) listener();
}
