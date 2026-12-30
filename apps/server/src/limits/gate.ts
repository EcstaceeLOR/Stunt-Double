import { existsSync } from "node:fs";
import type { CaseId, LinkCheck } from "@stunt-double/shared";
import { practiceSite } from "@stunt-double/shared/practice";
import type { CaseStore } from "../store/case-store.ts";
import type { Visitor } from "./visitor.ts";

export type Link = Exclude<LinkCheck, { decision: "refuse" }>;

export interface Limits {
  perHour: number;
  perDay: number;
  /** Without an account, where there is a way to sign in. */
  perDayAsGuest: number;
  /** Many homes can share one address, so a network may do more than one browser. */
  networkPerHour: number;
  /** Visits to one site by everyone together, so nobody can use us to flood it. */
  sitePerHour: number;
  waiting: number;
  picturesPerHour: number;
}

export const LIMITS: Limits = {
  perHour: 8,
  perDay: 25,
  perDayAsGuest: 10,
  networkPerHour: 30,
  sitePerHour: 6,
  waiting: 25,
  picturesPerHour: 15,
};

export interface GateOptions {
  store: CaseStore;
  limits?: Partial<Limits>;
  /** What the model has cost over the last day, and the most it may cost, in US dollars. */
  spentToday: () => number;
  dailyBudgetUsd: number;
  /** While this file exists, no visit starts. */
  pauseFile: string;
  now?: () => number;
}

export interface Refusal {
  status: 409 | 429 | 503;
  error: string;
  message: string;
  /** The visit that is in the way. */
  case?: CaseId;
}

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

const NO_MORE_TODAY =
  "The Double has done all the visits we can pay for today. Come back tomorrow, or try one of our own traps.";
const PAUSED = "The Double is resting. No visits are starting right now, so try again later.";

/** Decides who may start a visit. A no is always said in words, and before anything has happened. */
export class Gate {
  readonly #options: GateOptions;
  readonly #limits: Limits;
  readonly #now: () => number;
  readonly #pictures = new Map<string, number[]>();

  constructor(options: GateOptions) {
    this.#options = options;
    this.#limits = { ...LIMITS, ...options.limits };
    this.#now = options.now ?? Date.now;
  }

  /** Practice has simple habits to fall back on, so it is never what uses up the money. */
  mayUseModel({ practice }: { practice: boolean }): boolean {
    const { spentToday, dailyBudgetUsd } = this.#options;
    return spentToday() < (practice ? dailyBudgetUsd / 2 : dailyBudgetUsd);
  }

  /** Has to be followed by making the case at once, so that two requests can’t share one place. */
  refuse(visitor: Visitor, link: Link): Refusal | null {
    const { store } = this.#options;
    const limits = this.#limits;
    const now = this.#now();

    const going = store.unfinishedFor(visitor.id);
    if (going)
      return {
        status: 409,
        error: "one_at_a_time",
        message: "Your last visit is still going on. One Double at a time.",
        case: going,
      };
    const shut = this.shut(link.url);
    if (shut) return shut;

    const tooMany = (message: string): Refusal => ({ status: 429, error: "too_many", message });
    if (store.casesSince(now - HOUR, { visitor: visitor.id }) >= limits.perHour)
      return tooMany(`That’s ${limits.perHour} visits in an hour. Take a break and come back.`);
    const today = store.casesSince(now - DAY, { visitor: visitor.id });
    if (visitor.guest && today >= limits.perDayAsGuest)
      return {
        status: 429,
        error: "sign_in",
        message: `That’s ${today} visits in a day. Sign in to send more Doubles, or come back tomorrow.`,
      };
    if (today >= limits.perDay)
      return tooMany(`That’s ${limits.perDay} visits in a day. Come back tomorrow.`);
    if (store.casesSince(now - HOUR, { network: visitor.network }) >= limits.networkPerHour)
      return tooMany("Too many visits have come from your network. Try again in an hour.");
    if (
      !practiceSite(link.url) &&
      store.casesSince(now - HOUR, { target: targetOf(link) }) >= limits.sitePerHour
    )
      return tooMany("Doubles have been to this site a lot in the last hour. Try again later.");
    if (store.casesByStatus("queued").length >= limits.waiting)
      return tooMany("Too many people are waiting for a Double. Try again in a few minutes.");
    return null;
  }

  /** Asked again right before a visit starts, because it may have waited a while. */
  shut(url: string): Refusal | null {
    if (existsSync(this.#options.pauseFile))
      return { status: 503, error: "paused", message: PAUSED };
    if (!practiceSite(url) && !this.mayUseModel({ practice: false }))
      return { status: 503, error: "budget_spent", message: NO_MORE_TODAY };
    return null;
  }

  refusePicture(visitor: Visitor): Refusal | null {
    const now = this.#now();
    if (existsSync(this.#options.pauseFile))
      return { status: 503, error: "paused", message: PAUSED };
    for (const [network, times] of this.#pictures)
      if (times.every((at) => at < now - HOUR)) this.#pictures.delete(network);
    const recent = (this.#pictures.get(visitor.network) ?? []).filter((at) => at >= now - HOUR);
    if (recent.length >= this.#limits.picturesPerHour || !this.mayUseModel({ practice: false }))
      return {
        status: 429,
        error: "too_many",
        message: "We can’t read more pictures right now. Paste the link instead.",
      };
    this.#pictures.set(visitor.network, [...recent, now]);
    return null;
  }
}

/** A whole site, except where anyone can post. There, each page is somebody else’s. */
export const targetOf = (link: Link): string =>
  link.anyoneCanPost || link.shortened ? link.url : link.site;
