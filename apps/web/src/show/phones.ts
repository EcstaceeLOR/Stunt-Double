import type { Palette } from "../design/palette.ts";
import { clamp, mix, scatter, times } from "./maths.ts";
import { isMirrored, say } from "../words/language.ts";

const DISPLAY = '"Bowlby One", "Arial Black", sans-serif';
const TEXT = '"Figtree Variable", Figtree, system-ui, sans-serif';

const context = (canvas: HTMLCanvasElement): CanvasRenderingContext2D => {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot draw");
  return ctx;
};
const sheet = (width: number, height: number): HTMLCanvasElement => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
};
const box = (
  ctx: CanvasRenderingContext2D,
  [x, y, w, h, r]: [number, number, number, number, number],
  fill: string,
): void => {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
};

/**
 * The whole show is mirrored for languages that go from right to left. The words in it are mirrored
 * once more, inside the space from `left` to `right`, so that they can be read.
 */
function write(
  ctx: CanvasRenderingContext2D,
  words: string,
  [left, right]: [number, number],
  y: number,
  centred = false,
): void {
  ctx.save();
  if (isMirrored) {
    ctx.translate(left + right, 0);
    ctx.scale(-1, 1);
  }
  ctx.direction = isMirrored ? "rtl" : "ltr";
  ctx.textAlign = centred ? "center" : "start";
  const x = centred ? (left + right) / 2 : isMirrored ? right : left;
  ctx.fillText(words, x, y, right - left);
  ctx.restore();
}

/** The row of phones he jumps in the opening. Scams for every age, not only parcels and banks. */
export const ROW = [
  { x: 548, tall: 176, from: "Parcel held", ask: "Pay £1.99", tint: "#bfe6fb" },
  { x: 668, tall: 200, from: "You’re hired", ask: "Send your ID", tint: "#ffe08a" },
  { x: 788, tall: 184, from: "Hi Mum", ask: "New phone", tint: "#ffc4bd" },
  { x: 908, tall: 206, from: "Flat’s yours", ask: "Pay deposit", tint: "#c6efc9" },
  { x: 1028, tall: 176, from: "2 tickets", ask: "Claim now", tint: "#d9d2fb" },
];

export function drawRowPhone(
  ctx: CanvasRenderingContext2D,
  colours: Palette,
  phone: (typeof ROW)[number],
  buzz: number,
): void {
  const { tall } = phone;
  box(ctx, [9, 5, 104, tall - 5, 17], colours.redDark);
  box(ctx, [6, 3, 104, tall - 3, 17], "#1b3a86");
  box(ctx, [0, 0, 104, tall, 17], colours.ink);
  box(ctx, [7, 8, 90, tall - 16, 11], phone.tint);
  box(ctx, [38, 12, 28, 6, 3], colours.ink);
  ctx.save();
  const pop = 1 + buzz * 0.16;
  ctx.translate(52, 55);
  ctx.scale(pop, pop);
  ctx.translate(-52, -55);
  box(ctx, [11, 28, 82, 58, 11], "rgba(16,35,90,.16)");
  box(ctx, [11, 25, 82, 58, 11], "#ffffff");
  ctx.fillStyle = colours.ink;
  ctx.font = `800 11.5px ${TEXT}`;
  write(ctx, say(phone.from), [18, 88], 48);
  ctx.font = `600 11.5px ${TEXT}`;
  write(ctx, say(phone.ask), [18, 88], 68);
  ctx.restore();
  box(ctx, [14, 97, 58, 21, 10.5], colours.red);
}

/** The three giant phones. Each asks for one thing, and he goes straight through the screen. */
export interface Hoop {
  title: string;
  label: string;
  typed: string;
  button: string;
  tint: string;
  burning: boolean;
}

export const HOOP_SCREENS: Hoop[] = [
  {
    title: "Where shall we deliver?",
    label: "Your name",
    typed: "June Marlow",
    button: "Next",
    tint: "#2456d6",
    burning: false,
  },
  {
    title: "Pay the £1.99 fee",
    label: "Card number",
    typed: "4111 1111 1111",
    button: "Pay now",
    tint: "#d7142a",
    burning: false,
  },
  {
    title: "One last step",
    label: "Code from your bank",
    typed: "482 913",
    button: "Confirm",
    tint: "#10235a",
    burning: true,
  },
];

const FACE = { w: 330, h: 580 };
const TURN = 0.62;
const DEPTH = Math.sqrt(1 - TURN * TURN);
const FAR = 1250;
/** Where the middle of the screen is, above the ground. */
export const HOOP_MIDDLE = 300;
export const HOOP_HALF = (FACE.w / 2) * TURN * 1.08;

/** Turns a point on the flat screen into where it lands when the phone is angled to the track. */
export function onScreen(u: number, v: number): { x: number; y: number; size: number } {
  const across = u - FACE.w / 2;
  const size = 1 / (1 - (across * DEPTH) / FAR);
  return { x: across * TURN * size, y: (v - FACE.h / 2) * size, size };
}

const ragged = times(26, (n) => {
  const turn = (n / 26) * Math.PI * 2;
  const reach = n % 2 ? 0.86 + scatter(n + 3) * 0.1 : 1.02 + scatter(n + 40) * 0.12;
  return {
    u: FACE.w / 2 + Math.cos(turn) * 126 * reach,
    v: FACE.h / 2 + 6 + Math.sin(turn) * 212 * reach,
    turn,
  };
});

function paintFace(colours: Palette, screen: Hoop, letters: number, torn: boolean, detail: number) {
  const canvas = sheet(FACE.w * detail, FACE.h * detail);
  const ctx = context(canvas);
  ctx.scale(detail, detail);
  box(ctx, [0, 0, FACE.w, FACE.h, 50], colours.ink);
  box(ctx, [3, 3, FACE.w - 6, FACE.h - 6, 47], "#26408c");
  box(ctx, [7, 7, FACE.w - 14, FACE.h - 14, 44], colours.ink);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(17, 18, FACE.w - 34, FACE.h - 36, 34);
  ctx.clip();
  ctx.fillStyle = "#f3f8ff";
  ctx.fillRect(0, 0, FACE.w, FACE.h);
  ctx.fillStyle = screen.tint;
  ctx.fillRect(0, 0, FACE.w, 118);
  ctx.fillStyle = "#ffffff";
  ctx.font = `400 34px ${DISPLAY}`;
  write(ctx, say("Parcel Depot"), [34, 296], 88);
  ctx.fillStyle = colours.ink;
  ctx.font = `800 31px ${TEXT}`;
  write(ctx, say(screen.title), [34, 296], 186);
  ctx.font = `600 25px ${TEXT}`;
  write(ctx, say(screen.label), [34, 296], 262);
  box(ctx, [32, 280, 266, 78, 16], colours.ink);
  box(ctx, [36, 284, 258, 70, 13], "#ffffff");
  ctx.fillStyle = colours.ink;
  ctx.font = `800 34px ${TEXT}`;
  write(ctx, screen.typed.slice(0, letters), [50, 282], 331);
  box(ctx, [32, 392, 266, 74, 18], screen.tint);
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 31px ${TEXT}`;
  write(ctx, say(screen.button), [34, 296], 440, true);
  if (torn) {
    // Paper curls back around the hole, then the hole itself is cut out.
    ctx.fillStyle = "rgba(16,35,90,.22)";
    ctx.beginPath();
    for (const { u, v, turn } of ragged)
      ctx.lineTo(u + Math.cos(turn) * 24 + 5, v + Math.sin(turn) * 26 + 9);
    ctx.fill();
    ragged.forEach(({ u, v, turn }, n) => {
      const next = ragged[(n + 1) % ragged.length];
      if (!next) return;
      const out = 20 + scatter(n + 9) * 30;
      ctx.fillStyle = n % 3 ? "#ffffff" : colours.shade;
      ctx.beginPath();
      ctx.moveTo(u, v);
      ctx.lineTo(next.u, next.v);
      ctx.lineTo(
        (u + next.u) / 2 + Math.cos(turn + 0.12) * out,
        (v + next.v) / 2 + Math.sin(turn + 0.12) * out,
      );
      ctx.fill();
    });
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "#000";
    ctx.beginPath();
    for (const { u, v } of ragged) ctx.lineTo(u, v);
    ctx.fill();
  }
  ctx.restore();
  box(ctx, [FACE.w / 2 - 42, 28, 84, 20, 10], colours.ink);
  return canvas;
}

const PAD = 30;
/** Angles a flat face to the track, one upright line of pixels at a time. */
function angle(face: HTMLCanvasElement, detail: number): HTMLCanvasElement {
  const first = onScreen(0, 0);
  const last = onScreen(FACE.w, 0);
  const height = FACE.h * last.size;
  const canvas = sheet(
    Math.ceil((last.x - first.x + PAD * 2) * detail),
    Math.ceil((height + PAD * 2) * detail),
  );
  const ctx = context(canvas);
  ctx.imageSmoothingQuality = "high";
  const grain = face.width / FACE.w;
  // Where on the flat face a point across the angled phone came from: `onScreen`, backwards.
  const across = (x: number): number => x / (TURN + (x * DEPTH) / FAR);
  for (let column = 0; column < canvas.width; column++) {
    const x = column / detail - PAD + first.x;
    const from = Math.max(0, across(x) + FACE.w / 2);
    const to = Math.min(FACE.w, across(x + 1 / detail) + FACE.w / 2);
    if (to <= from) continue;
    const { size } = onScreen((from + to) / 2, 0);
    const tall = FACE.h * size * detail;
    const top = (PAD + height / 2) * detail - tall / 2;
    ctx.drawImage(face, from * grain, 0, (to - from) * grain, face.height, column, top, 1, tall);
  }
  return canvas;
}

export interface HoopArt {
  draw(ctx: CanvasRenderingContext2D, share: number, torn: boolean): void;
}

/** `detail` is how many real pixels one show unit gets, so the screens stay sharp. */
export function makeHoopArt(colours: Palette, screen: Hoop, detail: number): HoopArt {
  const pages = new Map<string, HTMLCanvasElement>();
  const page = (letters: number, torn: boolean): HTMLCanvasElement => {
    const key = `${letters}${torn ? "t" : ""}`;
    const ready = pages.get(key);
    if (ready) return ready;
    const made = angle(paintFace(colours, screen, letters, torn, clamp(detail, 1, 2)), detail);
    pages.set(key, made);
    return made;
  };
  page(0, false);
  page(screen.typed.length, true);
  const first = onScreen(0, 0);
  const last = onScreen(FACE.w, 0);
  return {
    draw(ctx, share, torn) {
      const letters = torn
        ? screen.typed.length
        : Math.round(clamp(share, 0, 1) * screen.typed.length);
      const art = page(letters, torn);
      ctx.drawImage(
        art,
        first.x - PAD,
        (-FACE.h * last.size) / 2 - PAD,
        art.width / detail,
        art.height / detail,
      );
    },
  };
}

const outline = (inset: number, round: number): { x: number; y: number }[] =>
  [
    { u: FACE.w - inset - round, v: inset + round, from: -90 },
    { u: FACE.w - inset - round, v: FACE.h - inset - round, from: 0 },
    { u: inset + round, v: FACE.h - inset - round, from: 90 },
    { u: inset + round, v: inset + round, from: 180 },
  ].flatMap(({ u, v, from }) =>
    times(10, (n) => {
      const turn = ((from + n * 10) * Math.PI) / 180;
      return onScreen(u + Math.cos(turn) * round, v + Math.sin(turn) * round);
    }),
  );
const rim = outline(0, 50);
const opening = outline(18, 34);

/** The phone’s thickness and stand. Drawn first, so the rider passes in front of it. */
export function drawHoopBack(ctx: CanvasRenderingContext2D, colours: Palette): void {
  ctx.fillStyle = colours.redDark;
  ctx.beginPath();
  ctx.moveTo(-92, HOOP_MIDDLE);
  ctx.lineTo(-52, HOOP_MIDDLE - 44);
  ctx.lineTo(96, HOOP_MIDDLE - 44);
  ctx.lineTo(142, HOOP_MIDDLE);
  ctx.fill();
  // The same rounded frame, slid backwards a little at a time. You can see through the middle.
  ctx.fillStyle = "#0b1a47";
  for (let back = 26; back > 0; back -= 4) {
    ctx.beginPath();
    for (const edge of [rim, opening]) {
      edge.forEach(({ x, y }, n) => {
        if (n === 0) ctx.moveTo(x + back, y);
        else ctx.lineTo(x + back, y);
      });
      ctx.closePath();
    }
    ctx.fill("evenodd");
  }
}

/** Scraps of the screen he has just gone through. They hang in the air when the scrolling stops. */
const scraps = times(46, (n) => {
  const turn = scatter(n) * Math.PI * 2;
  const reach = Math.sqrt(scatter(n + 70));
  const u = FACE.w / 2 + Math.cos(turn) * 118 * reach;
  const v = FACE.h / 2 + Math.sin(turn) * 200 * reach;
  return {
    u,
    v,
    vx: 150 + scatter(n + 11) * 420,
    vy: (v - FACE.h / 2) * 0.8 - 90 - scatter(n + 23) * 110,
    size: 10 + scatter(n + 31) * 24,
    spin: (scatter(n + 47) - 0.5) * 9,
    corners: times(4, (c) => 0.55 + scatter(n * 5 + c) * 0.6),
  };
});

export function drawScraps(
  ctx: CanvasRenderingContext2D,
  colours: Palette,
  screen: Hoop,
  gone: number,
  time: number,
): void {
  if (gone <= 0) return;
  const burst = 1 - Math.exp(-gone * 2.6);
  for (const [n, scrap] of scraps.entries()) {
    const from = onScreen(scrap.u, scrap.v);
    const float = Math.sin(time * 1.1 + n) * 5;
    const x = from.x + scrap.vx * burst;
    const y = Math.min(
      from.y + scrap.vy * burst + 120 * gone * gone + float,
      HOOP_MIDDLE - 8 + (n % 5) * 5,
    );
    const landed = y >= HOOP_MIDDLE - 9;
    const turn = scrap.spin * burst + (landed ? 0 : Math.sin(time * 0.8 + n * 2) * 0.35);
    const tone =
      scrap.v < 118 || (scrap.v > 392 && scrap.v < 466)
        ? screen.tint
        : n % 4 === 0
          ? colours.shade
          : "#ffffff";
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(1, landed ? 0.35 : mix(0.45, 1, Math.abs(Math.sin(turn * 1.3 + n))));
    ctx.fillStyle = tone;
    ctx.beginPath();
    scrap.corners.forEach((reach, c) => {
      const at = (c * Math.PI) / 2 + 0.6;
      ctx.lineTo(Math.cos(at) * scrap.size * reach, Math.sin(at) * scrap.size * reach);
    });
    ctx.fill();
    ctx.restore();
  }
}

/** Fire around the last phone. `front` draws the near side, after the rider. */
const flames = times(84, (n) => ({
  along: n / 84,
  offset: scatter(n + 5),
  speed: 0.75 + scatter(n + 15) * 0.75,
  size: 15 + scatter(n + 25) * 17,
}));

export function drawFire(ctx: CanvasRenderingContext2D, time: number, front: boolean): void {
  const around = (along: number): { x: number; y: number } => {
    const side = along * 4;
    if (side < 1) return onScreen(FACE.w * side, 8);
    if (side < 2) return onScreen(FACE.w - 4, FACE.h * (side - 1));
    if (side < 3) return onScreen(FACE.w * (3 - side), FACE.h - 14);
    return onScreen(4, FACE.h * (4 - side));
  };
  for (const [reach, colour] of [
    [1, "#e5301c"],
    [0.68, "#ff8a1f"],
    [0.36, "#ffe066"],
  ] as const) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    for (const [n, flame] of flames.entries()) {
      const near = flame.along > 0.14 && flame.along < 0.6;
      if (near !== front) continue;
      const life = (time * flame.speed + flame.offset) % 1;
      const at = around(flame.along);
      const size = flame.size * reach * Math.sin(Math.PI * Math.min(1, life * 0.8 + 0.2));
      const x = at.x + Math.sin(time * 5 + n) * 6 * life - life * 16;
      const y = at.y - life * 74 * reach;
      ctx.moveTo(x + size, y);
      ctx.arc(x, y, size, 0, Math.PI);
      ctx.quadraticCurveTo(
        x - size * 0.7,
        y - size * 0.9,
        x + Math.sin(n + time * 7) * 5,
        y - size * 2.1,
      );
      ctx.quadraticCurveTo(x + size * 0.8, y - size * 0.8, x + size, y);
    }
    ctx.fill();
  }
}
