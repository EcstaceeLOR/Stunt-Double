import { describe, expect, test } from "vitest";
import { FINISH, GROUND, HOOPS, LOOP, LOOP_LENGTH, loopX, openingX, spotAt } from "./track.ts";

describe("the track", () => {
  test("has no gaps: the rider never jumps from one height to another", () => {
    let before = spotAt(-400);
    for (let x = -399; x <= FINISH + 400; x += 1) {
      const now = spotAt(x);
      expect(Math.abs(now.y - before.y), `at ${x}`).toBeLessThan(6);
      before = now;
    }
  });

  test("never takes him under the ground", () => {
    for (let x = -400; x <= FINISH + 400; x += 7) expect(spotAt(x).y).toBeLessThanOrEqual(GROUND);
  });

  test("puts him in the air at every hoop and on the ground at the finish", () => {
    for (const hoop of HOOPS) expect(spotAt(hoop)).toMatchObject({ air: true, y: 474 });
    expect(spotAt(FINISH)).toEqual({ y: GROUND, lean: 0, air: false });
  });

  test("points his nose up on the way up and down on the way down", () => {
    expect(spotAt(560).lean).toBeLessThan(-15);
    expect(spotAt(1120).lean).toBeGreaterThan(15);
  });
});

describe("the opening loop", () => {
  test("starts and ends out of sight and only ever moves forwards", () => {
    let before = loopX(0, -300, 1700);
    expect(before).toBe(-300);
    for (let t = 0.02; t <= LOOP_LENGTH; t += 0.02) {
      const now = loopX(t, -300, 1700);
      expect(now, `at ${t.toFixed(2)}s`).toBeGreaterThanOrEqual(before);
      before = now;
    }
    expect(before).toBe(1700);
  });

  test("is slowest at the top of the jump", () => {
    const speed = (t: number) => loopX(t + 0.05, -300, 1700) - loopX(t, -300, 1700);
    const top = LOOP.in + LOOP.ramp + LOOP.flight / 2;
    expect(speed(top)).toBeLessThan(speed(LOOP.in + LOOP.ramp + 0.1) * 1.2);
    expect(speed(top)).toBeLessThan(speed(0.1) / 2);
  });

  test("covers the whole curve", () => {
    expect(openingX(0)).toBe(508);
    expect(openingX(1)).toBeCloseTo(1168, 5);
  });
});
