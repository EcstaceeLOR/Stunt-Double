import { expect, test } from "vitest";
import { contrast, inMood, palettes, type Mood, type ShowTime } from "./palette.ts";

test("contrast matches the published WCAG extremes", () => {
  expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
  expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
});

const everySky = (Object.keys(palettes) as ShowTime[]).flatMap((show) =>
  (["ordinary", "scam", "very_suspicious", "could_not_tell"] satisfies Mood[]).map((mood) => ({
    show,
    mood,
    colours: inMood(mood, show),
  })),
);
test.each(everySky)("text is readable in the $show show under a $mood sky", ({ colours }) => {
  for (const sky of colours.sky) expect(contrast(colours.onSky, sky)).toBeGreaterThan(4.5);
  expect(contrast(colours.onRed, colours.red)).toBeGreaterThan(4.5);
  expect(contrast(colours.onGo, colours.go)).toBeGreaterThan(4.5);
  expect(contrast(colours.onField, colours.field)).toBeGreaterThan(4.5);
  expect(contrast(colours.ink, colours.white)).toBeGreaterThan(4.5);
  expect(contrast(colours.white, colours.ink)).toBeGreaterThan(4.5);
});
