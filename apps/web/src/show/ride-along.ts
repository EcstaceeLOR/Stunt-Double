import type { Palette } from "../design/palette.ts";
import {
  drawClouds,
  drawConfetti,
  drawGround,
  drawRays,
  drawSky,
  drawStand,
  makeDust,
  type View,
} from "./arena.ts";
import { makeCape } from "./cape.ts";
import { clamp, ease, mix, scatter, smooth } from "./maths.ts";
import { drawRowPhone, ROW } from "./phones.ts";
import { BACK_WHEEL, capePins, drawRider, RIDE_HEIGHT, RIDER_SIZE, WHEEL } from "./rider.ts";
import { GROUND } from "./track.ts";

export interface RideAlongOptions {
  canvas: HTMLCanvasElement;
  colours: Palette;
  night: boolean;
  /** For people who ask for less motion: one still picture for each state. */
  calm: boolean;
  /** How high the controls are that stand on the ground, on a phone. */
  controls: () => number;
}

/** `waiting` revs at the start, `riding` crosses the arena, `done` stops and cheers. */
export type Act = "waiting" | "riding" | "done";

export interface RideAlong {
  setColours(colours: Palette, night: boolean): void;
  act(act: Act): void;
  /** One more phone on the track, which he jumps over. */
  jump(): void;
  stop(): void;
}

const CRUISE = 760;
/** How far ahead a new phone lands, and how long he is in the air for it. */
const AHEAD = 520;
const REACH = 640;
const HIGH = 300;

/** The same arena and rider as the home page, but the track is written as he goes. */
export function startRideAlong({
  canvas,
  colours,
  night,
  calm,
  controls,
}: RideAlongOptions): RideAlong {
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("This browser cannot draw");
  let paints = colours;
  let isNight = night;
  let state: Act = "waiting";
  let sharp = 1;
  let x = 0;
  let speed = 0;
  let roll = 0;
  let sink = 0;
  let sinkSpeed = 0;
  let wasInAir = false;
  let cheerFor = 0;
  let last = performance.now();
  let request = 0;
  let onStage = true;
  /** The last picture in the old colours, while the new ones burst out from the rider. */
  let wipe: { old: HTMLCanvasElement; since: number } | undefined;
  const jumps: { at: number; phone: number }[] = [];
  const dust = makeDust();
  const pose = { roll: 0, cheer: 0, tuck: 0, squash: 0, time: 0 };
  const cape = makeCape(capePins(pose));

  const fit = (): void => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    sharp = Math.min(devicePixelRatio, width <= 760 ? 2 : 1.5);
    canvas.width = Math.round(width * sharp);
    canvas.height = Math.round(height * sharp);
  };

  /** Height above the ground and lean, from whichever phone he is going over. */
  const flight = (): { up: number; lean: number } => {
    for (const { at } of jumps) {
      const share = (x - (at - REACH / 2)) / REACH;
      if (share <= 0 || share >= 1) continue;
      return { up: Math.sin(Math.PI * share) * HIGH, lean: mix(-24, 20, share) };
    }
    return { up: 0, lean: 0 };
  };

  const paint = (now: number): void => {
    const seconds = calm ? 1 : Math.min(0.05, (now - last) / 1000);
    last = now;
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const t = calm ? 2 : now / 1000;

    const pending = jumps.some(({ at }) => at + REACH / 2 > x);
    const wanted = state === "riding" || pending ? CRUISE : 0;
    speed = calm ? 0 : ease(speed, wanted, wanted > speed ? 1.6 : 2.2, seconds);
    if (speed < 4 && wanted === 0) speed = 0;
    x += speed * seconds;
    while (jumps[0] && jumps[0].at < x - 1600) jumps.shift();

    const { up, lean } = flight();
    const inAir = up > 1;
    if (wasInAir && !inAir) {
      sinkSpeed = 9;
      dust.puff(x - 40, GROUND + 4, 16, 130);
    }
    wasInAir = inAir;
    sinkSpeed += (-sink * 260 - sinkSpeed * 13) * seconds;
    sink = calm ? 0 : clamp(sink + sinkSpeed * seconds, -0.4, 1);
    const braking = state === "done" ? smooth(40, 500, speed) : 0;
    const angle = ((lean + braking * 11) * Math.PI) / 180;

    const narrow = width <= 760;
    // On a phone the page grows with what there is to say, and he stays the size he was.
    const size = narrow
      ? clamp(width / 800, 0.4, 0.8)
      : Math.max(height / 1420, Math.min(width / 1500, height / 1000));
    const across = width / size;
    const spotOnScreen = narrow ? 0.2 : 0.3;
    // Phones get deeper ground, because the controls are stacked on it.
    const bottom = narrow ? Math.max(800, GROUND + (controls() + 4) / size) : 800;
    const view: View = {
      left: x - across * spotOnScreen,
      right: x + across * (1 - spotOnScreen),
      top: bottom - height / size,
      bottom,
    };
    const engine = inAir || calm ? 0 : Math.sin(now / 23) * (state === "waiting" ? 1.5 : 0.8);
    const middle = {
      x: x + (inAir ? 0 : Math.sin(angle) * RIDE_HEIGHT),
      y: GROUND - up - (inAir ? RIDE_HEIGHT : Math.cos(angle) * RIDE_HEIGHT) + engine,
    };

    roll += (speed * seconds) / (WHEEL * RIDER_SIZE) + (inAir ? seconds * 7 : 0);
    const cheering = state === "done" && speed < 60;
    cheerFor = cheering ? cheerFor + seconds : 0;
    pose.roll = roll;
    pose.time = t;
    pose.squash = sink;
    pose.cheer = ease(pose.cheer, cheering ? 1 : 0, 7, seconds);
    pose.tuck = ease(pose.tuck, clamp(speed / 1500, 0, 1), 6, seconds);
    cape.move(
      calm ? 0.05 : seconds,
      capePins(pose),
      mix(260, 800, speed / CRUISE) + (inAir ? 260 : 0),
      t,
    );
    if (!inAir && speed > 240 && scatter(now) > 0.5)
      dust.puff(x + BACK_WHEEL.x * RIDER_SIZE - 20, GROUND + 6, 1, 46);

    ctx.setTransform(size * sharp, 0, 0, size * sharp, 0, 0);
    ctx.translate(-view.left, -view.top);
    const time = isNight ? "night" : "day";
    drawSky(ctx, paints, view, time, t);
    drawRays(ctx, paints, view.left + across * 0.62, view.top + (bottom - view.top) * 0.45, t);
    drawClouds(ctx, paints, view, x, t);
    drawStand(ctx, paints, view, x, t, inAir ? 0.7 : cheering ? 1 : 0.1, time);
    drawGround(ctx, paints, view, x);

    for (const { at, phone } of jumps) {
      const item = ROW[phone % ROW.length];
      if (!item || at < view.left - 200 || at > view.right + 200) continue;
      // It drops in from above, and ducks as he goes over.
      const drop = clamp((at - x) / AHEAD, 0, 1);
      const over = Math.max(0, 1 - Math.abs(at - x) / 110) * 0.18;
      ctx.save();
      ctx.translate(at, GROUND + 2 - smooth(0.72, 1, drop) * 700);
      ctx.scale(1 + over * 0.35, 1 - over);
      ctx.translate(-52, -item.tall);
      drawRowPhone(ctx, paints, item, 0);
      ctx.restore();
    }

    const high = clamp(up / HIGH, 0, 1);
    ctx.fillStyle = paints.shadow;
    ctx.beginPath();
    ctx.ellipse(x, GROUND + 5, mix(112, 52, high), mix(11, 6, high), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(middle.x, middle.y);
    ctx.rotate(angle);
    ctx.scale(RIDER_SIZE, RIDER_SIZE);
    drawRider(ctx, paints, pose, cape);
    ctx.restore();
    dust.draw(ctx, paints, seconds);
    drawConfetti(ctx, paints, view, t, smooth(0.1, 0.9, cheerFor) * (1 - smooth(6, 9, cheerFor)));

    if (wipe) {
      const share = (now - wipe.since) / 900;
      if (share >= 1 || calm) wipe = undefined;
      else {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const { width: w, height: h } = canvas;
        const from = { x: w * spotOnScreen, y: h * 0.7 };
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, w, h);
        ctx.arc(from.x, from.y, Math.hypot(w, h) * share * share, 0, Math.PI * 2);
        ctx.clip("evenodd");
        ctx.drawImage(wipe.old, 0, 0, w, h);
        ctx.restore();
      }
    }
  };

  const loop = (now: number): void => {
    if (!onStage) return;
    paint(now);
    request = requestAnimationFrame(loop);
  };
  const wake = (): void => {
    cancelAnimationFrame(request);
    last = performance.now();
    if (calm) paint(last);
    else request = requestAnimationFrame(loop);
  };
  const sizes = new ResizeObserver(() => {
    fit();
    paint(performance.now());
  });
  const sight = new IntersectionObserver(([entry]) => {
    onStage = entry?.isIntersecting ?? true;
    if (onStage) wake();
  });
  sizes.observe(canvas);
  sight.observe(canvas);
  fit();

  return {
    setColours(next, nextNight) {
      if (next === paints) return;
      if (!calm && canvas.width > 0) {
        const old = document.createElement("canvas");
        old.width = canvas.width;
        old.height = canvas.height;
        old.getContext("2d")?.drawImage(canvas, 0, 0);
        wipe = { old, since: performance.now() };
      }
      paints = next;
      isNight = nextNight;
      paint(performance.now());
    },
    act(next) {
      state = next;
      if (calm) paint(performance.now());
    },
    jump() {
      if (calm) return;
      // Phones queue up when steps come quickly, so each one still gets its own jump.
      const behind = (jumps.at(-1)?.at ?? -Infinity) + REACH * 0.98;
      jumps.push({ at: Math.max(x + AHEAD, behind), phone: jumps.length + Math.round(x / 700) });
    },
    stop() {
      onStage = false;
      cancelAnimationFrame(request);
      sizes.disconnect();
      sight.disconnect();
    },
  };
}
