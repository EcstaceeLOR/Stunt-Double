import { useLayoutEffect, useState } from "react";
import { palettes, type ShowTime } from "./palette.ts";

const KEY = "show-time";

const saved = (): ShowTime | undefined => {
  try {
    const value = localStorage.getItem(KEY);
    return value === "day" || value === "night" ? value : undefined;
  } catch {
    // Storage can be switched off. The show still goes on.
    return undefined;
  }
};

/** Day or night show: what the visitor picked, or else what their device prefers. */
export function useShowTime(): [ShowTime, (show: ShowTime) => void] {
  const [show, setShow] = useState<ShowTime>(
    () => saved() ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "day"),
  );
  // Before the first paint, so the page never flashes the wrong colours.
  useLayoutEffect(() => {
    const colours = palettes[show];
    const { style } = document.documentElement;
    style.colorScheme = show === "night" ? "dark" : "light";
    for (const [name, colour] of [
      ["sky", colours.sky[0]],
      ["on-sky", colours.onSky],
      ["ink", colours.ink],
      ["red", colours.red],
      ["red-dark", colours.redDark],
      ["foot", colours.ink],
    ] as const)
      style.setProperty(`--${name}`, colour);
  }, [show]);
  return [
    show,
    (next) => {
      setShow(next);
      try {
        localStorage.setItem(KEY, next);
      } catch {
        // Not remembered, but still changed for this visit.
      }
    },
  ];
}
