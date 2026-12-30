import type { Palette, ShowTime } from "./palette.ts";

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
