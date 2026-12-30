import { clamp, mix, smooth } from "./maths.ts";

/**
 * The track, in show units: 800 tall, with the ground at 640. The rider’s height and lean depend
 * only on how far along he is, so scrolling back rides the same stunt in reverse.
 */
export const GROUND = 640;
/** The crowd behind it, and the tips of the flags above them. */
export const STAND_TOP = 486;
export const FLAGS = STAND_TOP - 74;
/** One screen of scrolling moves the camera this far. */
export const STRETCH = 1480;
/** What the camera looks at in the opening jump. */
export const OPENING = 850;
export const HOOPS = [1, 2, 3].map((n) => OPENING + n * STRETCH);
export const FINISH = OPENING + 4 * STRETCH;
/** The rider keeps a little ahead of the camera, so he is just through each hoop when it stops. */
export const LEAD = 165;

const LIP = 556;
const RAMP = 178;
const REACH = 450;
const HOOP_TOP = 474;

export interface Spot {
  y: number;
  /** Degrees, nose up is negative. */
  lean: number;
  air: boolean;
}

/** The opening jump is a curve with a high, late peak. Points are sampled once, evenly by distance. */
const opening = (() => {
  const curve = (t: number, a: number, b: number, c: number, d: number): number =>
    (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d;
  const raw = Array.from({ length: 401 }, (_, n) => ({
    x: curve(n / 400, 508, 580, 1010, 1168),
    y: curve(n / 400, LIP, 350, 210, LIP),
    far: 0,
  }));
  raw.reduce((before, spot) => {
    spot.far = before.far + Math.hypot(spot.x - before.x, spot.y - before.y);
    return spot;
  });
  return raw;
})();
const openingLength = opening.at(-1)?.far ?? 1;

/** How far along the track the rider is after this share (0 to 1) of the opening jump’s curve. */
export function openingX(share: number): number {
  const far = clamp(share, 0, 1) * openingLength;
  const after = opening.findIndex((spot) => spot.far >= far);
  const b = opening[Math.max(1, after)];
  const a = opening[Math.max(1, after) - 1];
  if (!a || !b) return 508;
  return mix(a.x, b.x, (far - a.far) / (b.far - a.far || 1));
}

function openingY(x: number): number {
  const after = opening.findIndex((spot) => spot.x >= x);
  const b = opening[Math.max(1, after)];
  const a = opening[Math.max(1, after) - 1];
  if (!a || !b) return LIP;
  return mix(a.y, b.y, (x - a.x) / (b.x - a.x || 1));
}

/** Ramp, flight, ramp: `from` and `to` are the lips the rider leaves and lands on. */
function jump(x: number, from: number, to: number, flight: (x: number) => number, tilt: number) {
  if (x < from - RAMP || x > to + RAMP) return undefined;
  if (x < from) return { y: mix(GROUND, LIP, (x - from + RAMP) / RAMP), lean: -25, air: false };
  if (x > to) return { y: mix(LIP, GROUND, (x - to) / RAMP), lean: 25, air: false };
  return { y: flight(x), lean: mix(-tilt, tilt, smooth(from, to, x)), air: true };
}

export function spotAt(x: number): Spot {
  const start = jump(x, 508, 1168, openingY, 28);
  if (start) return start;
  for (const hoop of HOOPS) {
    const flight = (at: number): number => HOOP_TOP + (LIP - HOOP_TOP) * ((at - hoop) / REACH) ** 2;
    const through = jump(x, hoop - REACH, hoop + REACH, flight, 20);
    if (through) return through;
  }
  return { y: GROUND, lean: 0, air: false };
}

/** The ramps to draw: where the lip is, and which way it faces. */
export const RAMPS: { lip: number; foot: number }[] = [
  { lip: 508, foot: 508 - RAMP },
  { lip: 1168, foot: 1168 + RAMP },
  ...HOOPS.flatMap((hoop) => [
    { lip: hoop - REACH, foot: hoop - REACH - RAMP },
    { lip: hoop + REACH, foot: hoop + REACH + RAMP },
  ]),
];
export const RAMP_LIP = LIP;

/** The opening jump plays on a loop until the visitor scrolls. Seconds in, position out. */
export const LOOP = { in: 0.8, ramp: 0.3, flight: 3.3, land: 0.2, out: 0.7, rest: 0.5 };
export const LOOP_LENGTH = Object.values(LOOP).reduce((sum, part) => sum + part, 0);

export function loopX(clock: number, left: number, right: number): number {
  let t = clock;
  const lipIn = 508;
  const lipOut = 1168;
  if (t < LOOP.in) return mix(left, lipIn - RAMP, t / LOOP.in);
  t -= LOOP.in;
  if (t < LOOP.ramp) return mix(lipIn - RAMP, lipIn, t / LOOP.ramp);
  t -= LOOP.ramp;
  if (t < LOOP.flight) {
    const n = t / LOOP.flight;
    // Slowest at the top, where there is the most to look at.
    return openingX(n + 0.115 * Math.sin(2 * Math.PI * n));
  }
  t -= LOOP.flight;
  if (t < LOOP.land) return mix(lipOut, lipOut + RAMP, t / LOOP.land);
  t -= LOOP.land;
  return mix(lipOut + RAMP, Math.max(right, lipOut + RAMP), clamp(t / LOOP.out, 0, 1));
}
