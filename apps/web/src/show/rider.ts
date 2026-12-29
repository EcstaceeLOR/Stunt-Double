import type { Palette } from "../design/palette.ts";
import type { Cape, Pins } from "./cape.ts";
import { mix } from "./maths.ts";

/** The rider is drawn around the middle of the bike, facing right. Wheels touch down 72 below it. */
export const RIDER_SIZE = 1.28;
export const RIDE_HEIGHT = 72 * RIDER_SIZE;
export const WHEEL = 32;
export const BACK_WHEEL = { x: -62, y: 40 };

export interface Pose {
  /** Turn of the wheels, in radians. */
  roll: number;
  /** 0 holds the handlebar, 1 punches the air. */
  cheer: number;
  /** 0 sits upright, 1 tucks in behind the bars. */
  tuck: number;
  /** How far the wheels have pushed up into the frame. */
  squash: number;
  time: number;
}

type Point = [x: number, y: number];

export const capePins = (pose: Pose): Pins => ({
  neck: { x: -6 + pose.tuck * 7, y: -84 + pose.tuck * 7 },
  waist: { x: -22, y: -34 },
});

export function drawRider(ctx: CanvasRenderingContext2D, colours: Palette, pose: Pose, cape: Cape) {
  const { ink, red, redDark, white, shade, blue, yellow } = colours;
  const line = (colour: string, width: number, ...points: Point[]): void => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.stroke();
  };
  const disc = (colour: string, x: number, y: number, r: number): void => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const shape = (colour: string, path: string): void => {
    ctx.fillStyle = colour;
    ctx.fill(new Path2D(path));
  };
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const drop = pose.squash * 9;
  const wheel = (x: number): void => {
    const y = BACK_WHEEL.y;
    disc(ink, x, y, WHEEL);
    disc(white, x, y, 20.5);
    ctx.strokeStyle = shade;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let spoke = 0; spoke < 3; spoke++) {
      const turn = pose.roll + (spoke * Math.PI) / 3;
      ctx.moveTo(x - Math.cos(turn) * 20, y - Math.sin(turn) * 20);
      ctx.lineTo(x + Math.cos(turn) * 20, y + Math.sin(turn) * 20);
    }
    ctx.stroke();
    // A painted patch on the tyre, so you can see it turn.
    ctx.strokeStyle = blue;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, y, 26, pose.roll, pose.roll + 0.9);
    ctx.stroke();
    disc(red, x, y, 7);
  };

  ctx.save();
  ctx.translate(0, drop);
  cape.draw(ctx, red, redDark);
  ctx.restore();

  wheel(-62);
  wheel(64);

  ctx.save();
  ctx.translate(0, drop);
  line(ink, 9, [-62, 40 - drop], [-22, 4], [34, 4], [4, 38], [-40, 38]);
  line(yellow, 11, [-92, 31], [-20, 26]);
  line("rgba(255,255,255,.55)", 3, [-88, 28], [-30, 24]);
  line(shade, 8, [64, 40 - drop], [45, -24]);
  line(ink, 8, [45, -24], [42, -34], [26, -46]);
  shape(red, "M-8 -14C6 -30 38 -28 46 -10L36 6L-10 6Z");
  shape("rgba(255,255,255,.38)", "M0 -15C10 -25 28 -25 37 -17C26 -20 12 -19 0 -15Z");
  disc(yellow, 41, -14, 6);
  shape(ink, "M-66 -18L-8 -12L-10 4L-52 2Z");

  const shoulder: Point = [mix(8, 16, pose.tuck), mix(-72, -66, pose.tuck)];
  const hip: Point = [-26, -18];
  line(white, 32, hip, shoulder);
  line(shade, 9, [hip[0] - 9, hip[1] + 1], [shoulder[0] - 13, shoulder[1] + 8]);
  line(blue, 8, [-18, -31], [shoulder[0] - 5, shoulder[1] + 9]);
  line(shade, 20, [-26, -12], [18, -4], [4, 32]);
  line(white, 17, [-26, -15], [18, -7], [5, 28]);
  line(red, 15, [4, 31], [21, 36]);

  const helmet = { x: shoulder[0] + 10, y: shoulder[1] - 32 };
  ctx.save();
  ctx.translate(helmet.x, helmet.y);
  ctx.rotate(pose.tuck * 0.12 + Math.sin(pose.time * 2.1) * 0.03 - pose.cheer * 0.16);
  disc(white, 0, 0, 26);
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.clip();
  disc(shade, -13, 17, 20);
  shape(white, "M-30 -30H30V6C14 16 -8 14 -30 2Z");
  ctx.restore();
  shape(ink, "M-2 -10C8 -15 22 -11 26 0C27 5 26 9 24 12L0 10C-6 6 -7 -6 -2 -10Z");
  shape("rgba(255,255,255,.5)", "M6 -9C14 -11 20 -7 22 -1L17 -2C15 -6 11 -8 6 -9Z");
  shape(red, "M-25 -5C-21 -18 -9 -26 5 -25.500L3 -18C-7 -18 -15 -12 -18 -2Z");
  ctx.restore();

  const wave = Math.sin(pose.time * 7) * 0.22 * pose.cheer;
  const elbow: Point = [mix(30, 44, pose.cheer), mix(-56, -80, pose.cheer)];
  const hand: Point = [mix(30, 58 + Math.sin(wave) * 40, pose.cheer), mix(-45, -130, pose.cheer)];
  line(shade, 16, shoulder, elbow, hand);
  line(white, 12, [shoulder[0], shoulder[1] - 1], [elbow[0], elbow[1] - 1], hand);
  disc(red, hand[0], hand[1], 9.5);
  ctx.restore();
}
