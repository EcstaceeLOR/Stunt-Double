import { createHash } from "node:crypto";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import {
  type Browser,
  type BrowserContext,
  chromium,
  devices,
  type Download,
  type ElementHandle,
  type Page,
  type Request,
} from "playwright-core";
import {
  type Observation,
  PageElement,
  type PuppetAction,
  type PuppetEvent,
  type Recording,
  type VisitRequest,
  type VisitSummary,
} from "@stunt-double/shared";
import { collectElements } from "./collect.ts";
import { trustEgressProxy } from "./egress.ts";
import { GuardProxy } from "./guard-proxy.ts";
import { sentFields } from "./sent-fields.ts";

export interface SessionOptions {
  /** Where videos and downloads are kept until Home has fetched them. */
  dir: string;
  /** `chromium`, or a browser already installed on this computer such as `chrome`. */
  browser?: string;
  /** Chromium's own sandbox. Only off where the operating system does not allow it. */
  sandbox?: boolean;
  /** Tests visit pages on this computer. Never set on a real Double. */
  allowPrivate?: boolean;
  /** The one address that may be reached, for practice sites. */
  only?: string;
}

type EventDetail = PuppetEvent extends infer E
  ? E extends unknown
    ? Omit<E, "at">
    : never
  : never;

/** Ordinary devices, each telling the truth about being a Chrome browser. */
const LOOKS = {
  phone: "Pixel 7",
  other_phone: "Galaxy S24",
  desktop: "Desktop Chrome",
} as const satisfies Record<VisitRequest["device"], string>;

const MAX_ELEMENTS = 150;
const MAX_TEXT = 8000;
const MAX_FRAMES = 8;
const MAX_EVENTS = 5000;
const MAX_TABS = 8;
const MAX_DOWNLOADS = 5;
const QUIET_MS = 400;
const SETTLE_MS = 5000;
const MAX_LOOKS = 3;

const clip = (text: string, max: number) => (text.length > max ? text.slice(0, max) : text);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A hostile page can block forever. Nothing that touches one is awaited without a limit. */
async function within<T, F>(ms: number, work: Promise<T>, fallback: F): Promise<T | F> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<F>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  try {
    return await Promise.race([work.catch(() => fallback), limit]);
  } finally {
    clearTimeout(timer);
  }
}

/** One browser making one visit. Knows how to look and touch, and nothing about why. */
export class Session {
  readonly #options: SessionOptions;
  readonly #proxy: GuardProxy;
  readonly #startedAt = performance.now();
  readonly #events: PuppetEvent[] = [];
  readonly #tabs: { page: Page; openedAt: number }[] = [];
  readonly #open = new Set<Page>();
  readonly #typed = new Set<string>();
  readonly #refs = new Map<string, ElementHandle>();
  readonly #pending = new Set<Request>();
  #browser: Browser | undefined;
  #context: BrowserContext | undefined;
  #reported = 0;
  readonly #downloads: Promise<void>[] = [];
  /** Answers that turned out not to be pages. The browser only calls them downloads a bit later. */
  #filesComing = 0;
  #lastActivity = 0;

  constructor(options: SessionOptions) {
    this.#options = options;
    this.#proxy = new GuardProxy({
      ...(options.allowPrivate ? { allowPrivate: true } : {}),
      ...(options.only ? { only: options.only } : {}),
      onRefused: (host, why) =>
        this.#record({ type: "refused_connection", host: clip(host, 260), why }),
    });
  }

  async visit(request: VisitRequest): Promise<Observation> {
    await mkdir(this.#options.dir, { recursive: true });
    const look = devices[LOOKS[request.device]];

    this.#browser = await chromium.launch({
      channel: this.#options.browser ?? "chromium",
      chromiumSandbox: this.#options.sandbox ?? true,
      proxy: { server: await this.#proxy.listen() },
      args: [
        // Without this, WebRTC could open connections that skip the proxy.
        "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
        "--disable-quic",
        ...(await trustEgressProxy()),
      ],
    });
    this.#context = await this.#browser.newContext({
      ...look,
      locale: request.locale,
      timezoneId: request.timezone,
      serviceWorkers: "block",
      acceptDownloads: true,
      recordVideo: { dir: this.#options.dir, size: look.viewport },
    });
    this.#context.setDefaultTimeout(5000);
    this.#context.on("page", (page) => this.#follow(page));

    const page = await this.#context.newPage();
    const problem = await page.goto(request.url, { waitUntil: "commit", timeout: 20_000 }).then(
      () => null,
      (error: unknown) => `The page did not open: ${reason(error)}`,
    );
    return this.#observe(problem);
  }

  async act(action: PuppetAction): Promise<Observation> {
    const problem = await this.#perform(action).then(
      () => null,
      (error: unknown) => reason(error),
    );
    return this.#observe(problem);
  }

  /** Closes the browser, which also finishes the video files. */
  async finish(): Promise<VisitSummary> {
    const at = this.#clock();
    const tabs = [...this.#tabs];
    // Closing the browser cuts off whatever is still coming in, and a file is evidence.
    const patience = performance.now() + 5000;
    while (this.#downloads.length < this.#filesComing && performance.now() < patience)
      await sleep(50);
    await within(5000, Promise.allSettled(this.#downloads), []);
    await within(15_000, this.#context?.close() ?? Promise.resolve(), undefined);
    const recordings: Recording[] = [];
    for (const { page, openedAt } of tabs) {
      const file = `video-${recordings.length}.webm`;
      const saved = await within(
        10_000,
        page
          .video()
          ?.saveAs(join(this.#options.dir, file))
          .then(() => true) ?? Promise.resolve(false),
        false,
      );
      if (saved) recordings.push({ file, at: openedAt });
    }
    await this.close();
    return { at, events: this.#events, recordings };
  }

  async close(): Promise<void> {
    await within(10_000, this.#browser?.close() ?? Promise.resolve(), undefined);
    await this.#proxy.close();
  }

  #clock(): number {
    return Math.round(performance.now() - this.#startedAt);
  }

  #record(detail: EventDetail): void {
    if (this.#events.length < MAX_EVENTS) this.#events.push({ ...detail, at: this.#clock() });
  }

  /** The newest tab that is still open, which is the one a person would be looking at. */
  get #current(): Page | undefined {
    return this.#tabs.findLast((tab) => this.#open.has(tab.page))?.page;
  }

  #follow(page: Page): void {
    if (this.#open.size >= MAX_TABS) {
      void page.close().catch(() => undefined);
      return;
    }
    if (this.#tabs.length > 0) this.#record({ type: "new_tab", url: clip(page.url(), 4096) });
    this.#tabs.push({ page, openedAt: this.#clock() });
    this.#open.add(page);
    const statuses = new Map<string, number>();

    page.on("close", () => this.#open.delete(page));
    page.on("request", (request) => {
      this.#pending.add(request);
      this.#lastActivity = performance.now();
      this.#noteRequest(request, page);
    });
    const settled = (request: Request) => {
      this.#pending.delete(request);
      this.#lastActivity = performance.now();
    };
    page.on("requestfinished", settled);
    const answered = new WeakSet<Request>();
    page.on("response", (response) => answered.add(response.request()));
    page.on("requestfailed", (request) => {
      settled(request);
      const isFile = request.isNavigationRequest() && answered.has(request);
      if (isFile && this.#filesComing < MAX_DOWNLOADS) this.#filesComing++;
    });
    page.on("response", (response) => {
      if (response.request().isNavigationRequest()) statuses.set(response.url(), response.status());
    });
    page.on("framenavigated", (frame) => {
      if (frame !== page.mainFrame() || frame.url() === "about:blank") return;
      const url = frame.url();
      this.#record({
        type: "page",
        url: clip(url, 4096),
        status: statuses.get(url.split("#")[0] ?? url) ?? null,
      });
    });
    page.on("websocket", (socket) => {
      socket.on("framesent", ({ payload }) => {
        if (this.#carriesTyped(payload.toString()))
          this.#record({ type: "sent", to: clip(socket.url(), 4096), method: "WS", fields: [] });
      });
    });
    page.on("dialog", (dialog) => {
      this.#record({
        type: "dialog",
        kind: dialog.type(),
        message: clip(dialog.message(), 1000),
      });
      void dialog.accept().catch(() => undefined);
    });
    page.on("download", (download) => {
      const kept = this.#downloads.length < MAX_DOWNLOADS;
      if (kept) this.#downloads.push(this.#keepDownload(download));
      else void within(2000, download.cancel(), undefined);
    });
  }

  #noteRequest(request: Request, page: Page): void {
    const from = request.redirectedFrom();
    if (from && request.isNavigationRequest() && requestFrame(request) === page.mainFrame()) {
      this.#record({
        type: "redirect",
        from: clip(from.url(), 4096),
        to: clip(request.url(), 4096),
      });
    }
    const url = request.url();
    if (!url.startsWith("http")) return;
    const method = request.method();
    const body = request.postData();
    const query = [...new URL(url).searchParams];
    // Some kits send what was typed as part of an image address, so look past form posts too.
    const leaksInAddress = query.some(([, value]) => this.#carriesTyped(value));
    if ((method === "GET" || method === "HEAD") && !leaksInAddress) return;
    if (method === "OPTIONS") return;
    this.#record({
      type: "sent",
      to: clip(url, 4096),
      method,
      fields: [
        ...sentFields(body, request.headers()["content-type"] ?? ""),
        ...(leaksInAddress ? query.map(([name]) => clip(name, 100)) : []),
      ].slice(0, 60),
    });
  }

  #carriesTyped(text: string): boolean {
    for (const typed of this.#typed) if (text.includes(typed)) return true;
    return false;
  }

  /** Hashes a download and deletes it. Nothing a page hands us is ever opened. */
  async #keepDownload(download: Download): Promise<void> {
    const name = clip(download.suggestedFilename(), 200);
    const path = await within(15_000, download.path(), null);
    if (path === null) await within(2000, download.cancel(), undefined);
    const content = path === null ? null : await readFile(path).catch(() => null);
    this.#record({
      type: "download",
      name,
      sha256: content && createHash("sha256").update(content).digest("hex"),
      bytes: content?.byteLength ?? null,
    });
    if (path !== null) await rm(path, { force: true });
  }

  async #perform(action: PuppetAction): Promise<void> {
    const page = this.#current;
    if (!page) throw new Error("Every tab has been closed");
    switch (action.do) {
      case "click":
        return this.#target(action.ref).click({ timeout: 4000 });
      case "type": {
        const field = this.#target(action.ref);
        if (action.text.length >= 4) this.#typed.add(action.text);
        await field.click({ timeout: 4000 });
        await field.fill("", { timeout: 2000 }).catch(() => undefined);
        // Typed key by key like a person, which also moves through one-box-per-digit code fields.
        return page.keyboard.type(action.text, { delay: 35 });
      }
      case "select":
        await this.#target(action.ref).selectOption({ label: action.option }, { timeout: 4000 });
        return;
      case "scroll": {
        const height = page.viewportSize()?.height ?? 800;
        return page.mouse.wheel(0, (action.direction === "down" ? 0.8 : -0.8) * height);
      }
      case "back":
        if (!(await page.goBack({ waitUntil: "commit", timeout: 8000 })))
          throw new Error("There is no page to go back to");
        return;
      case "wait":
        await sleep(action.seconds * 1000);
    }
  }

  #target(ref: string): ElementHandle {
    const element = this.#refs.get(ref);
    if (!element) throw new Error(`${ref} is not on this page any more`);
    return element;
  }

  /** Waits until the page stops loading, or until it is clear that it never will. */
  async #settle(): Promise<void> {
    const deadline = performance.now() + SETTLE_MS;
    await sleep(150);
    while (performance.now() < deadline) {
      const quietFor = performance.now() - this.#lastActivity;
      if (quietFor > QUIET_MS && this.#pending.size === 0) return;
      await sleep(80);
    }
  }

  async #observe(problem: string | null): Promise<Observation> {
    for (let look = 1; ; look++) {
      await this.#settle();
      const page = this.#current;
      if (!page) return this.#blank(problem ?? "Every tab has been closed");
      const url = page.url();
      const seen = await this.#capture(page, problem);
      // The page can move on, or open a new tab, while it is being looked at.
      const moved = this.#current !== page || page.url() !== url;
      // A slow page can still be empty when it stops loading, so an empty one gets another look.
      const empty = !seen.text.trim() && seen.elements.length === 0;
      if ((!moved && !empty) || look === MAX_LOOKS) return { ...seen, events: this.#newEvents() };
      if (empty) await sleep(1000);
    }
  }

  async #capture(page: Page, problem: string | null): Promise<Observation> {
    const [title, text, elements, canScrollDown] = await Promise.all([
      within(2000, page.title(), ""),
      this.#text(page),
      this.#elements(page),
      within(
        2000,
        page.evaluate(() => scrollY + innerHeight < document.documentElement.scrollHeight - 4),
        false,
      ),
    ]);
    const screenshot = await within(
      6000,
      page.screenshot({ type: "jpeg", quality: 60, scale: "css", timeout: 5000 }),
      null,
    );
    return {
      at: this.#clock(),
      url: clip(page.url(), 4096),
      title: clip(title, 500),
      text,
      elements,
      tabs: this.#open.size,
      canScrollDown,
      screenshot: screenshot?.toString("base64") ?? null,
      problem: problem && clip(problem, 300),
      events: [],
    };
  }

  #blank(problem: string): Observation {
    return {
      at: this.#clock(),
      url: "",
      title: "",
      text: "",
      elements: [],
      tabs: 0,
      canScrollDown: false,
      screenshot: null,
      problem: clip(problem, 300),
      events: this.#newEvents(),
    };
  }

  #newEvents(): PuppetEvent[] {
    const fresh = this.#events.slice(this.#reported).slice(-500);
    this.#reported = this.#events.length;
    return fresh;
  }

  async #text(page: Page): Promise<string> {
    const parts = await Promise.all(
      page
        .frames()
        .slice(0, MAX_FRAMES)
        .map((frame) =>
          within(
            2500,
            frame.evaluate((max) => document.body.innerText.slice(0, max), MAX_TEXT),
            "",
          ),
        ),
    );
    return clip(parts.filter(Boolean).join("\n\n"), MAX_TEXT);
  }

  /** Lists what can be used on the page and remembers which element each `ref` stands for. */
  async #elements(page: Page): Promise<PageElement[]> {
    for (const handle of this.#refs.values()) void handle.dispose().catch(() => undefined);
    this.#refs.clear();
    const listed: PageElement[] = [];
    const frames = await Promise.all(
      page
        .frames()
        .slice(0, MAX_FRAMES)
        .map((frame) =>
          within(
            3000,
            (async () => {
              const result = await frame.evaluateHandle(collectElements, MAX_ELEMENTS);
              const found: unknown = await result.evaluate((r) => r.found);
              const nodes = await (await result.getProperty("nodes")).getProperties();
              return {
                found: Array.isArray(found) ? (found as unknown[]) : [],
                nodes,
                // From the browser itself, so the page has no say in it.
                address: frame === page.mainFrame() ? null : clip(frame.url(), 500),
              };
            })(),
            null,
          ),
        ),
    );
    for (const frame of frames) {
      for (const [index, item] of (frame?.found ?? []).entries()) {
        const node = frame?.nodes.get(String(index));
        const element = node?.asElement() as ElementHandle | null | undefined;
        if (!element || listed.length >= MAX_ELEMENTS) continue;
        const ref = `e${listed.length + 1}`;
        // The page ran this code, so its answer is checked like any other outside input.
        const checked = PageElement.safeParse({
          ...(item as object),
          ref,
          frame: frame?.address ?? null,
          // An inner page counts from its own corner, which is not where the picture starts.
          ...(frame?.address ? { box: null } : {}),
        });
        if (!checked.success) continue;
        listed.push(checked.data);
        this.#refs.set(ref, element);
      }
    }
    return listed;
  }
}

function requestFrame(request: Request) {
  try {
    return request.frame();
  } catch {
    return null;
  }
}

/** Playwright's errors carry a long log. The first line is the part that says what went wrong. */
function reason(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("intercepts pointer events")) return "Something is covering that element";
  if (/Timeout \d+ms exceeded/.test(message)) return "The page did not respond in time";
  return (message.split("\n")[0] ?? "").replace(/^\w+\.\w+: /, "");
}
