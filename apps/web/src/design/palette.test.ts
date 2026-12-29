import { expect, test } from "vitest";
import { contrast, palettes } from "./palette.ts";

test("contrast matches the published WCAG extremes", () => {
  expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
  expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
});

test.each(Object.entries(palettes))("text is readable in the %s show", (_, colours) => {
  for (const sky of colours.sky) expect(contrast(colours.onSky, sky)).toBeGreaterThan(4.5);
  expect(contrast(colours.onRed, colours.red)).toBeGreaterThan(4.5);
  expect(contrast(colours.ink, colours.white)).toBeGreaterThan(4.5);
  expect(contrast(colours.white, colours.ink)).toBeGreaterThan(4.5);
});
