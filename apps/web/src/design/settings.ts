import { useSyncExternalStore } from "react";
import { HELP, type Country } from "../help/contacts.ts";
import type { ShowTime } from "./palette.ts";

/** What somebody has picked for themselves. Anything else follows their device. */
export interface Settings {
  "show-time": ShowTime;
  motion: "less";
  "film-sound": "off";
  view: "simple";
  home: Country | "other";
}

const ALLOWED: { [Name in keyof Settings]: readonly Settings[Name][] } = {
  "show-time": ["day", "night"],
  motion: ["less"],
  "film-sound": ["off"],
  view: ["simple"],
  home: [...(Object.keys(HELP) as Country[]), "other"],
};
const NAMES = Object.keys(ALLOWED) as (keyof Settings)[];

const CHANGED = "settings-changed";
/** Storage can be switched off. Then a choice lasts until the page is closed. */
const unsaved = new Map<string, string>();

export function getSetting<Name extends keyof Settings>(name: Name): Settings[Name] | undefined {
  let value = unsaved.get(name);
  try {
    value ??= localStorage.getItem(name) ?? undefined;
  } catch {
    // Nothing was saved, so nothing was picked.
  }
  return ALLOWED[name].find((allowed) => allowed === value);
}

export function setSetting<Name extends keyof Settings>(
  name: Name,
  value: Settings[Name] | undefined,
): void {
  unsaved.delete(name);
  try {
    if (value === undefined) localStorage.removeItem(name);
    else localStorage.setItem(name, value);
  } catch {
    if (value !== undefined) unsaved.set(name, value);
  }
  dispatchEvent(new Event(CHANGED));
}

export const forgetSettings = (): void => {
  for (const name of NAMES) setSetting(name, undefined);
};

const follow = (changed: () => void): (() => void) => {
  addEventListener(CHANGED, changed);
  addEventListener("storage", changed);
  return () => {
    removeEventListener(CHANGED, changed);
    removeEventListener("storage", changed);
  };
};

export const useSetting = <Name extends keyof Settings>(name: Name): Settings[Name] | undefined =>
  useSyncExternalStore(follow, () => getSetting(name));

const useDevice = (query: string): boolean =>
  useSyncExternalStore(
    (changed) => {
      const device = matchMedia(query);
      device.addEventListener("change", changed);
      return () => device.removeEventListener("change", changed);
    },
    () => matchMedia(query).matches,
  );

const LESS_MOTION = "(prefers-reduced-motion: reduce)";

/** Whether to stand still: because the visitor said so here, or on their device. */
export const isCalm = (): boolean =>
  getSetting("motion") === "less" || matchMedia(LESS_MOTION).matches;

export function useCalm(): boolean {
  const picked = useSetting("motion") === "less";
  return useDevice(LESS_MOTION) || picked;
}

/** Day or night show: what the visitor picked, or else what their device prefers. */
export function useShowTime(): [ShowTime, (show: ShowTime) => void] {
  const picked = useSetting("show-time");
  const dark = useDevice("(prefers-color-scheme: dark)");
  return [picked ?? (dark ? "night" : "day"), (show) => setSetting("show-time", show)];
}

/** Scrolls to something, without the ride for those who don’t want one. */
export const bringIntoView = (found: Element | null | undefined): void => {
  found?.scrollIntoView({ behavior: isCalm() ? "instant" : "smooth" });
};
