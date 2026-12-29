import type { Palette, ShowTime } from "../design/palette.ts";
import { clamp, scatter, smooth, times } from "./maths.ts";
import { FINISH, GROUND, RAMP_LIP, RAMPS } from "./track.ts";

type Ctx = CanvasRenderingContext2D;

/** What part of the show is on screen, in show units. */
export interface View {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Repeats something every `gap` units across the view, however far the layer has slid. */
const along = (view: View, slide: number, gap: number, draw: (x: number, n: number) => void) => {
  const first = Math.floor((view.left + slide - gap) / gap);
  const last = Math.ceil((view.right + slide + gap) / gap);
  for (let n = first; n <= last; n++) draw(n * gap - slide, n);
};

export function drawSky(
  ctx: Ctx,
  colours: Palette,
  view: View,
  show: ShowTime,
  time: number,
): void {
  const sky = ctx.createLinearGradient(0, view.top, 0, 580);
  sky.addColorStop(0, colours.sky[0]);
  sky.addColorStop(1, colours.sky[1]);
  ctx.fillStyle = sky;
  ctx.fillRect(view.left, view.top, view.right - view.left, 600 - view.top);
  if (show === "night") {
    ctx.fillStyle = "#ffffff";
    along(view, 0, 47, (x, n) => {
      const y = view.top + scatter(n + 8) * (440 - view.top);
      ctx.globalAlpha = 0.35 + 0.45 * Math.abs(Math.sin(time * (0.4 + scatter(n)) + n));
      ctx.beginPath();
      ctx.arc(x + scatter(n + 2) * 40, y, 1 + scatter(n + 4) * 1.5, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }
}

/** Rays turn slowly behind the rider, wherever he goes. */
export function drawRays(ctx: Ctx, colours: Palette, x: number, y: number, time: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(time * 0.05);
  ctx.fillStyle = colours.rays;
  ctx.beginPath();
  for (let n = 0; n < 14; n++) {
    const from = (n / 14) * Math.PI * 2;
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(from) * 2600, Math.sin(from) * 2600);
    ctx.lineTo(Math.cos(from + 0.21) * 2600, Math.sin(from + 0.21) * 2600);
  }
  ctx.fill();
  ctx.restore();
}

export function drawClouds(ctx: Ctx, colours: Palette, view: View, slide: number, time: number) {
  ctx.fillStyle = colours.cloud;
  along(view, slide * 0.14 + time * 7, 520, (x, n) => {
    const size = 0.7 + scatter(n + 3) * 0.7;
    const y = 90 + scatter(n + 17) * 250;
    ctx.globalAlpha = 0.5 + scatter(n + 6) * 0.35;
    ctx.beginPath();
    for (const [dx, dy, r] of [
      [0, 0, 34],
      [38, -16, 44],
      [84, -4, 36],
      [116, 8, 22],
      [-30, 10, 20],
    ] as const) {
      ctx.moveTo(x + (dx + r) * size, y + dy * size);
      ctx.arc(x + dx * size, y + dy * size, r * size, 0, Math.PI * 2);
    }
    ctx.roundRect(x - 48 * size, y + 4 * size, 184 * size, 26 * size, 13 * size);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}

const STAND_TOP = 486;

/** The crowd jumps higher the more is going on. */
export function drawStand(
  ctx: Ctx,
  colours: Palette,
  view: View,
  slide: number,
  time: number,
  thrill: number,
  show: ShowTime,
): void {
  const away = slide * 0.42;
  ctx.fillStyle = colours.stand;
  ctx.fillRect(view.left, STAND_TOP, view.right - view.left, 100);
  const flash: [number, number][] = [];
  for (const [shade, colour] of colours.crowd.entries()) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    for (let row = 0; row < 3; row++) {
      along(view, away + row * 13, 31, (x, n) => {
        const who = n * 3 + row;
        if (Math.floor(scatter(who) * colours.crowd.length) !== shade) return;
        const mood = 0.5 + scatter(who + 9);
        const hop = Math.abs(Math.sin(time * (3 + mood * 2.4) + who)) * (1.5 + thrill * 13 * mood);
        const y = STAND_TOP + 10 + row * 25 - hop;
        ctx.moveTo(x + 8, y);
        ctx.arc(x, y, 8, 0, Math.PI * 2);
        ctx.roundRect(x - 11, y + 8, 22, 30, 9);
        if (scatter(who + 21) < thrill * 0.75) {
          const swing = Math.sin(time * 9 + who) * 4;
          ctx.roundRect(x - 14 + swing, y - 16, 5, 28, 2.5);
          ctx.roundRect(x + 9 + swing, y - 16, 5, 28, 2.5);
        }
        if (scatter(who + Math.floor(time * 5) * 7.7) > 0.997 - thrill * 0.01) flash.push([x, y]);
      });
    }
    ctx.fill();
  }
  ctx.fillStyle = "#ffffff";
  for (const [x, y] of show === "night" ? flash : []) {
    ctx.beginPath();
    for (let n = 0; n < 8; n++) {
      const reach = n % 2 ? 3 : 15;
      ctx.lineTo(x + Math.cos((n * Math.PI) / 4) * reach, y + Math.sin((n * Math.PI) / 4) * reach);
    }
    ctx.fill();
  }
  ctx.fillStyle = colours.standRail;
  ctx.fillRect(view.left, STAND_TOP + 74, view.right - view.left, 6);
  along(view, away, 190, (x, n) => {
    // Flags along the back rail ripple in the wind.
    ctx.fillStyle = colours.standRail;
    ctx.fillRect(x - 2, STAND_TOP - 74, 4, 76);
    ctx.fillStyle = n % 2 ? colours.red : colours.yellow;
    ctx.beginPath();
    ctx.moveTo(x + 2, STAND_TOP - 74);
    for (let s = 0; s <= 6; s++)
      ctx.lineTo(
        x + 2 + s * 9,
        STAND_TOP - 74 + s * 2.2 + Math.sin(time * 6 - s * 0.8 + n) * s * 0.9,
      );
    for (let s = 6; s >= 0; s--)
      ctx.lineTo(
        x + 2 + s * 9,
        STAND_TOP - 44 - s * 2.2 + Math.sin(time * 6 - s * 0.8 + n) * s * 0.9,
      );
    ctx.fill();
  });
}

export function drawGround(ctx: Ctx, colours: Palette, view: View, slide: number): void {
  const width = view.right - view.left;
  ctx.fillStyle = colours.far;
  ctx.fillRect(view.left, 566, width, 80);
  // A striped barrier keeps the crowd back.
  ctx.fillStyle = colours.white;
  ctx.fillRect(view.left, 588, width, 26);
  ctx.fillStyle = colours.red;
  ctx.beginPath();
  along(view, slide * 0.72, 84, (x) => {
    ctx.moveTo(x, 614);
    ctx.lineTo(x + 16, 588);
    ctx.lineTo(x + 58, 588);
    ctx.lineTo(x + 42, 614);
    ctx.closePath();
  });
  ctx.fill();
  ctx.fillStyle = "rgba(16,35,90,.16)";
  ctx.fillRect(view.left, 614, width, 7);
  const dirt = ctx.createLinearGradient(0, 630, 0, 800);
  dirt.addColorStop(0, colours.ground);
  dirt.addColorStop(1, colours.groundLow);
  ctx.fillStyle = dirt;
  ctx.fillRect(view.left, 632, width, Math.max(170, view.bottom - 632));
  // Tyre tracks and grit, nearer ones sliding faster.
  ctx.fillStyle = colours.shadow;
  for (const [y, gap, speed, long] of [
    [664, 130, 1, 54],
    [700, 210, 1.14, 90],
    [752, 330, 1.34, 150],
  ] as const) {
    ctx.globalAlpha = 0.4;
    ctx.beginPath();
    along(view, slide * speed, gap, (x, n) => {
      ctx.roundRect(
        x + scatter(n + y) * 60,
        y + scatter(n) * 14,
        long * (0.5 + scatter(n + 4)),
        5,
        3,
      );
    });
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Ramps are planked on top, striped on the side and stand a little in front of the track. */
export function drawRamps(ctx: Ctx, colours: Palette, view: View): void {
  for (const { lip, foot } of RAMPS) {
    if (Math.max(lip, foot) < view.left - 40 || Math.min(lip, foot) > view.right + 40) continue;
    const way = Math.sign(lip - foot);
    const base = GROUND + 14;
    ctx.fillStyle = colours.shadow;
    ctx.beginPath();
    ctx.ellipse((lip + foot) / 2 + way * 14, base + 3, 112, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = colours.redDark;
    ctx.beginPath();
    ctx.moveTo(lip, RAMP_LIP);
    ctx.lineTo(lip + way * 15, RAMP_LIP + 7);
    ctx.lineTo(lip + way * 15, base - 5);
    ctx.lineTo(lip, base);
    ctx.fill();
    ctx.fillStyle = colours.red;
    ctx.beginPath();
    ctx.moveTo(foot, GROUND);
    ctx.lineTo(lip, RAMP_LIP);
    ctx.lineTo(lip, base);
    ctx.lineTo(foot, base);
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "rgba(255,255,255,.94)";
    for (let n = 0; n < 5; n++) {
      const x = foot + way * (18 + n * 40);
      ctx.beginPath();
      ctx.moveTo(x, base);
      ctx.lineTo(x + way * 40, RAMP_LIP - 20);
      ctx.lineTo(x + way * 58, RAMP_LIP - 20);
      ctx.lineTo(x + way * 18, base);
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = colours.ink;
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(foot - way * 6, GROUND + 3);
    ctx.lineTo(lip, RAMP_LIP + 2);
    ctx.stroke();
  }
}

/** Dots mark the opening jump. The ones he has passed light up. */
export function drawArc(
  ctx: Ctx,
  colours: Palette,
  spots: { x: number; y: number }[],
  done: number,
) {
  for (const spot of spots) {
    const passed = spot.x < done;
    ctx.fillStyle = passed ? colours.red : colours.white;
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, passed ? 6 : 3.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawFinish(ctx: Ctx, colours: Palette, view: View, time: number): void {
  const x = FINISH - 250;
  if (x > view.right + 100 || x + 640 < view.left) return;
  for (const post of [x, x + 560]) {
    ctx.fillStyle = colours.shadow;
    ctx.beginPath();
    ctx.ellipse(post + 14, GROUND + 6, 40, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = colours.ink;
    ctx.fillRect(post, 246, 24, GROUND - 240);
    ctx.fillStyle = "#26408c";
    ctx.fillRect(post + 17, 246, 7, GROUND - 240);
  }
  // A chequered cloth, hung between the posts, sagging and moving with the air.
  const across = 20;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < across; col++) {
      const at = (c: number, r: number): [number, number] => [
        x + 12 + (c / across) * 560,
        240 +
          r * 28 +
          Math.sin((c / across) * Math.PI) * 16 +
          Math.sin(time * 3 + c * 0.55) * (2 + r * 2.4),
      ];
      ctx.fillStyle = (row + col) % 2 ? colours.ink : colours.white;
      ctx.beginPath();
      ctx.moveTo(...at(col, row));
      ctx.lineTo(...at(col + 1.03, row));
      ctx.lineTo(...at(col + 1.03, row + 1.03));
      ctx.lineTo(...at(col, row + 1.03));
      ctx.fill();
    }
  }
}

const paper = times(110, (n) => ({
  x: scatter(n + 1),
  y: scatter(n + 2),
  speed: 0.5 + scatter(n + 3) * 0.7,
  size: 7 + scatter(n + 4) * 9,
}));

export function drawConfetti(ctx: Ctx, colours: Palette, view: View, time: number, much: number) {
  if (much <= 0) return;
  const tones = [colours.red, colours.white, colours.yellow, colours.blue];
  const tall = 740 - view.top;
  for (const [n, bit] of paper.entries()) {
    if (n / paper.length > much) break;
    const fall = (bit.y + time * bit.speed * 0.13) % 1;
    const x = view.left + bit.x * (view.right - view.left) + Math.sin(time * 1.4 + n) * 26;
    ctx.save();
    ctx.translate(x, view.top + fall * tall);
    ctx.rotate(time * bit.speed * 2 + n);
    ctx.scale(1, Math.cos(time * 5 * bit.speed + n));
    ctx.fillStyle = tones[n % 4] ?? colours.red;
    ctx.fillRect(-bit.size / 2, -bit.size / 3, bit.size, bit.size * 0.66);
    ctx.restore();
  }
}

/** Two searchlights follow him at night, and the bike has its headlight on. */
export function drawBeams(
  ctx: Ctx,
  view: View,
  rider: { x: number; y: number },
  time: number,
): void {
  for (const side of [-1, 1]) {
    const foot = (view.left + view.right) / 2 + side * (view.right - view.left) * 0.34;
    const sway = Math.sin(time * 0.7 + side) * 34;
    const beam = ctx.createRadialGradient(foot, 600, 0, foot, 600, 760);
    beam.addColorStop(0, "rgba(255,240,190,.36)");
    beam.addColorStop(1, "rgba(255,240,190,0)");
    ctx.fillStyle = beam;
    const reach = 800 / Math.hypot(rider.x + sway - foot, rider.y - 90 - 600);
    const far = { x: foot + (rider.x + sway - foot) * reach, y: 600 + (rider.y - 690) * reach };
    ctx.beginPath();
    ctx.moveTo(foot - 9, 600);
    ctx.lineTo(far.x - 130, far.y);
    ctx.lineTo(far.x + 130, far.y);
    ctx.lineTo(foot + 9, 600);
    ctx.fill();
  }
}

export interface Dust {
  puff(x: number, y: number, count: number, force: number): void;
  draw(ctx: Ctx, colours: Palette, seconds: number): void;
}

export function makeDust(): Dust {
  let bits: { x: number; y: number; vx: number; vy: number; age: number; size: number }[] = [];
  let made = 0;
  return {
    puff(x, y, count, force) {
      for (let n = 0; n < count && bits.length < 140; n++) {
        made++;
        const way = scatter(made) - 0.62;
        bits.push({
          x: x + way * 20,
          y,
          vx: way * force * 2.4,
          vy: -scatter(made + 5) * force,
          age: 0,
          size: 7 + scatter(made + 8) * 13,
        });
      }
    },
    draw(ctx, colours, seconds) {
      ctx.fillStyle = colours.white;
      for (const bit of bits) {
        bit.age += seconds * 1.5;
        bit.x += bit.vx * seconds;
        bit.y = Math.min(GROUND + 12, bit.y + bit.vy * seconds);
        bit.vx *= 1 - seconds * 2.4;
        bit.vy += seconds * 70;
        ctx.globalAlpha = clamp((1 - bit.age) * 0.7, 0, 1);
        ctx.beginPath();
        ctx.arc(bit.x, bit.y, bit.size * (0.5 + smooth(0, 1, bit.age)), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      bits = bits.filter((bit) => bit.age < 1);
    },
  };
}
