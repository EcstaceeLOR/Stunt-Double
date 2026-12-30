import { useSyncExternalStore } from "react";

const CHANGED = "route-changed";

const follow = (changed: () => void): (() => void) => {
  addEventListener("popstate", changed);
  addEventListener(CHANGED, changed);
  return () => {
    removeEventListener("popstate", changed);
    removeEventListener(CHANGED, changed);
  };
};

/** The address of the page, without the name of the site. */
export const usePath = (): string => useSyncExternalStore(follow, () => location.pathname);

export function goTo(path: string): void {
  history.pushState(null, "", path);
  scrollTo({ top: 0, behavior: "instant" });
  dispatchEvent(new Event(CHANGED));
}
