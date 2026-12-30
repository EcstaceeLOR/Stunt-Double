// Takes in what a phone shares with Stunt Double, and shows notifications. It keeps no pages, so
// nobody is ever left with an old version.

const INBOX = "shared-in";

addEventListener("install", () => skipWaiting());
addEventListener("activate", (event) => event.waitUntil(clients.claim()));

addEventListener("fetch", (event) => {
  const { method, url } = event.request;
  if (method === "POST" && new URL(url).pathname === "/share") event.respondWith(takeIn(event));
});

/** What was shared stays on the phone until the page has read it. Nothing opens a link. */
async function takeIn({ request }) {
  const form = await request.formData();
  const text = ["title", "text", "url"]
    .map((name) => form.get(name))
    .filter((part, n, all) => typeof part === "string" && part && all.indexOf(part) === n)
    .join("\n");
  const inbox = await caches.open(INBOX);
  const picture = form.get("picture");
  await inbox.put("/shared-in/text", new Response(text));
  if (picture instanceof File && picture.size > 0)
    await inbox.put("/shared-in/picture", new Response(picture));
  return Response.redirect("/?shared", 303);
}

addEventListener("push", (event) => event.waitUntil(show()));

/** The message that woke us is empty. What happened is asked for here, straight from our server. */
async function show() {
  const reply = await fetch("/api/notices", { method: "POST" }).catch(() => null);
  const notice = reply?.ok ? await reply.json() : null;
  await registration.showNotification(notice?.title ?? "The Double is back.", {
    body: notice?.body ?? "Open Stunt Double to see what happened.",
    icon: "/icon-192.png",
    badge: "/badge.png",
    tag: notice?.url ?? "visit",
    data: notice?.url ?? "/visits",
  });
}

addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(open(event.notification.data));
});

async function open(path) {
  const address = new URL(path, location.origin).href;
  const pages = await clients.matchAll({ type: "window" });
  const page = pages.find(({ url }) => url === address);
  if (page) await page.focus();
  else await clients.openWindow(address);
}
