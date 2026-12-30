import { useState } from "react";
import type { Palette, ShowTime } from "./palette.ts";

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

/** Gives the page the same colours as the painted show. */
export function paintPage(colours: Palette, show: ShowTime): void {
  const { style } = document.documentElement;
  style.colorScheme = show === "night" ? "dark" : "light";
  for (const [name, colour] of [
    ["sky", colours.sky[0]],
    ["sky-low", colours.sky[1]],
    ["on-sky", colours.onSky],
    ["ink", colours.ink],
    ["red", colours.red],
    ["go", colours.go],
    ["go-dark", colours.goDark],
    ["on-go", colours.onGo],
    ["ground", colours.groundLow],
    // Ink disappears against a night sky.
    ["frame", show === "night" ? colours.standRail : colours.ink],
    ["field", colours.field],
    ["on-field", colours.onField],
    ["foot", colours.ink],
  ] as const)
    style.setProperty(`--${name}`, colour);
}

/** Day or night show: what the visitor picked, or else what their device prefers. */
export function useShowTime(): [ShowTime, (show: ShowTime) => void] {
  const [show, setShow] = useState<ShowTime>(
    () => saved() ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "day"),
  );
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
