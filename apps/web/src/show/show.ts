import { palettes, type ShowTime } from "../design/palette.ts";
import {
  drawArc,
  drawBeams,
  drawClouds,
  drawConfetti,
  drawFinish,
  drawGround,
  drawRamps,
  drawRays,
  drawSky,
  drawStand,
  makeDust,
  type View,
} from "./arena.ts";
import { isMirrored } from "../words/language.ts";
import { makeCape } from "./cape.ts";
import { clamp, ease, mix, scatter, smooth, times } from "./maths.ts";
import {
  drawFire,
  drawHoopBack,
  drawRowPhone,
  drawScraps,
  HOOP_MIDDLE,
  HOOP_SCREENS,
  makeHoopArt,
  ROW,
  type HoopArt,
} from "./phones.ts";
import { BACK_WHEEL, capePins, drawRider, RIDE_HEIGHT, RIDER_SIZE, WHEEL } from "./rider.ts";
import {
  GROUND,
  HOOPS,
  LEAD,
  LOOP,
  LOOP_LENGTH,
  loopX,
  OPENING,
  openingX,
  spotAt,
  STRETCH,
} from "./track.ts";

export interface ShowOptions {
  canvas: HTMLCanvasElement;
  show: ShowTime;
  /** True for people who ask for less motion: still pictures that change only when they scroll. */
  calm: boolean;
  /** How many screens down the ride the visitor has scrolled, 0 to 4. */
  progress: () => number;
  /** Called with the smoothed position, so the words move with the scenery. */
  onMove: (progress: number) => void;
}

export interface Show {
  setShow(show: ShowTime): void;
  /** Sends him round again, with a backflip. */
  flip(): void;
  stop(): void;
}

/**
 * Where to point the camera, and how big one show unit is, for this size of screen. The opening jump
 * is seen from further back, so that it never covers the words. `riding` (0 to 1) zooms in.
 */
function frame(width: number, height: number, riding: number) {
  if (width > 760) {
    const ride = Math.min(width / 1280, height / 780);
    // How far the headline and the form reach from the left. The ramp starts to the right of them.
    const headline = clamp(Math.min(width * 0.05, height * 0.092), 38, 84);
    const words = width * 0.05 + Math.max(500, headline * 7.8);
    const opening = Math.min(ride, Math.max(0.6, (width * 0.74 - words) / 472));
    return { size: mix(opening, ride, riding), focus: mix(0.74, 0.664, riding) };
  }
  const opening = clamp(Math.min(width / 600, (height - 440) / 720), 0.3, 0.85);
  const ride = clamp(Math.min(width / 600, (height - 300) / 740), 0.3, 0.85);
  return { size: mix(opening, ride, riding), focus: 0.5 };
}

const arc = times(35, (n) => {
  const x = openingX(n / 34);
  return { x, y: spotAt(x).y + 8 };
});

export function startShow({ canvas, show, calm, progress, onMove }: ShowOptions): Show {
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("This browser cannot draw");

  let time = show;
  let sharp = 1;
  let hoops: HoopArt[] = [];
  let seen = progress();
  let clock = calm ? LOOP.in + LOOP.ramp + LOOP.flight / 2 : 0;
  let flipping = false;
  let riderX = -9999;
  let speed = 0;
  let roll = 0;
  let sink = 0;
  let sinkSpeed = 0;
  let shake = 0;
  let wasInAir = false;
  let last = performance.now();
  let request = 0;
  let onStage = true;
  const point = { x: 0, y: 0 };
  const look = { x: 0, y: 0 };
  const dust = makeDust();
  const row = ROW.map(() => ({ squash: 0, speed: 0, buzz: 0 }));
  const pose = { roll: 0, cheer: 0, tuck: 0, squash: 0, time: 0 };
  const cape = makeCape(capePins(pose));
  let nextBuzz = 1;

  const prepare = (): void => {
    const { size } = frame(canvas.clientWidth, canvas.clientHeight, 1);
    hoops = HOOP_SCREENS.map((screen) => makeHoopArt(palettes[time], screen, size * sharp));
  };
  const fit = (): void => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    sharp = Math.min(devicePixelRatio, width <= 760 ? 2 : 1.5);
    canvas.width = Math.round(width * sharp);
    canvas.height = Math.round(height * sharp);
    prepare();
  };

  const paint = (now: number): void => {
    const seconds = Math.min(0.05, (now - last) / 1000);
    last = now;
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const colours = palettes[time];
    const t = calm ? 2 : now / 1000;

    const wanted = progress();
    seen = calm ? Math.round(wanted) : ease(seen, wanted, 9, seconds);
    if (Math.abs(seen - wanted) < 0.0005) seen = wanted;
    onMove(seen);
    // In the opening he loops by himself. As soon as you scroll, he rides with you instead.
    const taken = smooth(0.02, 0.34, seen);
    const { size, focus } = frame(width, height, taken);
    look.x = ease(look.x, point.x, 4, seconds);
    look.y = ease(look.y, point.y, 4, seconds);

    const across = width / size;
    const camera = OPENING + seen * STRETCH - focus * across + look.x * 10;
    const view: View = {
      left: camera,
      right: camera + across,
      top: 800 - height / size,
      bottom: 800,
    };

    if (!calm) clock += seconds;
    if (clock > LOOP_LENGTH) {
      if (taken > 0) clock = LOOP_LENGTH;
      else {
        clock = 0;
        flipping = false;
      }
    }
    const home = OPENING - focus * across;
    const looping = loopX(clock, home - 260, home + across + 260);
    const riding = OPENING + LEAD + seen * STRETCH;
    const x = taken >= 1 ? riding : mix(looping, riding, taken);
    const moved = riderX < -9000 || Math.abs(x - riderX) > 700 ? 0 : x - riderX;
    riderX = x;
    speed = ease(speed, seconds > 0 ? moved / seconds : 0, 10, seconds);
    const spot = spotAt(x);

    const finish = smooth(3.8, 3.97, seen);
    const braking = smooth(3.62, 3.82, seen) * (1 - smooth(3.86, 3.97, seen));
    const flight = LOOP.in + LOOP.ramp;
    const flip = flipping
      ? -360 * smooth(0.12, 0.88, clamp((clock - flight) / LOOP.flight, 0, 1)) * (1 - taken)
      : 0;
    const lean = spot.lean + flip + braking * 13 + (spot.air ? Math.sin(t * 1.3) * 2 : 0);
    const angle = (lean * Math.PI) / 180;

    if (wasInAir && !spot.air && Math.abs(speed) > 60) {
      sinkSpeed = 9;
      shake = 1;
      dust.puff(x - 40, GROUND + 4, 16, 130);
    }
    wasInAir = spot.air;
    sinkSpeed += (-sink * 260 - sinkSpeed * 13) * seconds;
    sink = clamp(sink + sinkSpeed * seconds, -0.4, 1);
    shake = Math.max(0, shake - seconds * 3.2);
    const engine = spot.air || calm ? 0 : Math.sin(now / 23) * 0.8;

    // On the ground the wheels hold the track. In the air he turns around the middle of the bike.
    const lift = spot.air ? RIDE_HEIGHT : Math.cos(angle) * RIDE_HEIGHT;
    const middle = {
      x: x + (spot.air ? 0 : Math.sin(angle) * RIDE_HEIGHT) - braking * 14,
      y: spot.y - lift + engine + (spot.air ? Math.sin(t * 1.7) * 5 : 0) - braking * 14,
    };

    roll += moved / (WHEEL * RIDER_SIZE) + (spot.air ? seconds * 7 : 0);
    pose.roll = roll;
    pose.time = t;
    pose.squash = sink;
    pose.cheer = ease(pose.cheer, seen > 3.9 ? 1 : 0, 7, calm ? 1 : seconds);
    pose.tuck = ease(pose.tuck, finish > 0.5 ? 0 : clamp(Math.abs(speed) / 1500, 0, 1), 6, seconds);
    const wind = mix(260, 900, clamp(Math.abs(speed) / 900, 0, 1)) * mix(1, 0.32, finish);
    cape.move(calm ? 0.05 : seconds, capePins(pose), wind + (spot.air ? 260 : 0), t);
    if (!spot.air && !calm && Math.abs(speed) > 240 && scatter(now) > 0.45) {
      dust.puff(x + BACK_WHEEL.x * RIDER_SIZE - 20, GROUND + 6, 1, 46);
    }

    const hoopsGone = HOOPS.map((hoop) => (x - hoop) / 320);
    const bursting = Math.max(0, ...hoopsGone.map((gone) => 1 - Math.abs(gone - 0.35) / 0.9));
    const thrill = clamp(Math.max(spot.air ? 0.55 : 0.08, bursting, finish), 0, 1);

    const jolt = calm ? 0 : shake * shake * 7;
    ctx.setTransform(size * sharp, 0, 0, size * sharp, 0, 0);
    ctx.translate(-view.left + Math.sin(now / 17) * jolt, -view.top + Math.cos(now / 13) * jolt);

    const slide = seen * STRETCH;
    drawSky(ctx, colours, view, time, t);
    drawRays(ctx, colours, OPENING + slide + look.x * 24, 330 + look.y * 16, t);
    drawClouds(ctx, colours, view, slide + look.x * 30, t);
    if (time === "night") drawBeams(ctx, view, middle, t);
    drawStand(ctx, colours, view, slide, t, thrill, time);
    drawGround(ctx, colours, view, slide);
    drawFinish(ctx, colours, view, t);

    const near = (at: number): boolean => at > view.left - 420 && at < view.right + 420;
    if (near(OPENING)) drawArc(ctx, colours, arc, taken > 0 && taken < 1 ? 0 : x);

    // Phones duck as he goes over, and one of them buzzes now and then.
    nextBuzz -= seconds;
    if (nextBuzz < 0) {
      nextBuzz = 0.55;
      const lucky = row[Math.floor(scatter(now) * row.length)];
      if (lucky) lucky.buzz = 1;
    }
    for (const [n, item] of ROW.entries()) {
      const state = row[n];
      if (!state || !near(OPENING)) continue;
      const over = spot.air ? Math.max(0, 1 - Math.abs(item.x + 52 - x) / 100) : 0;
      state.speed += ((over * 0.2 - state.squash) * 170 - state.speed * 9) * seconds;
      state.squash += state.speed * seconds;
      state.buzz = Math.max(0, state.buzz - seconds * 1.9);
      ctx.fillStyle = colours.shadow;
      ctx.beginPath();
      ctx.ellipse(item.x + 64, GROUND + 4, 68, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.translate(item.x + 52, GROUND + 2);
      ctx.rotate(Math.sin(now / 15) * state.buzz * 0.035);
      ctx.scale(1 + state.squash * 0.35, 1 - state.squash);
      ctx.translate(-52, -item.tall);
      drawRowPhone(ctx, colours, item, Math.sin(Math.PI * state.buzz));
      ctx.restore();
    }
    drawRamps(ctx, colours, view);

    const ground = spot.air ? GROUND + 6 : spot.y + 4;
    const high = clamp((GROUND - spot.y) / 300, 0, 1);
    const shade = (): void => {
      ctx.fillStyle = colours.shadow;
      ctx.beginPath();
      ctx.ellipse(x, ground, mix(112, 52, high), mix(11, 6, high), 0, 0, Math.PI * 2);
      ctx.fill();
    };
    const rider = (): void => {
      ctx.save();
      ctx.translate(middle.x, middle.y);
      ctx.rotate(angle);
      ctx.scale(RIDER_SIZE, RIDER_SIZE);
      if (time === "night") {
        const beam = ctx.createLinearGradient(50, 0, 340, 30);
        beam.addColorStop(0, "rgba(255,244,190,.62)");
        beam.addColorStop(1, "rgba(255,244,190,0)");
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(46, -20);
        ctx.lineTo(340, -50);
        ctx.lineTo(340, 92);
        ctx.lineTo(46, -8);
        ctx.fill();
      }
      drawRider(ctx, colours, pose, cape);
      ctx.restore();
    };

    if (Math.abs(sink) < 2) shade();
    const at = HOOPS.findIndex((hoop) => Math.abs(hoop - x) < STRETCH / 2);
    for (const [n, hoop] of HOOPS.entries()) {
      if (!near(hoop)) continue;
      const art = hoops[n];
      const screen = HOOP_SCREENS[n];
      const gone = hoopsGone[n] ?? 0;
      if (!art || !screen) continue;
      const torn = gone > -0.2;
      const typing = smooth(n + 0.42, n + 0.78, seen);
      ctx.save();
      ctx.translate(hoop, GROUND - HOOP_MIDDLE);
      ctx.fillStyle = colours.shadow;
      ctx.beginPath();
      ctx.ellipse(26, HOOP_MIDDLE + 6, 170, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      drawHoopBack(ctx, colours);
      if (screen.burning) drawFire(ctx, t, false);
      ctx.restore();

      // Behind the screen: the part of him that is already through.
      if (n === at) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(hoop, view.top - 50, view.right - hoop + 50, 950 - view.top);
        ctx.clip();
        rider();
        ctx.restore();
      }
      ctx.save();
      ctx.translate(hoop, GROUND - HOOP_MIDDLE);
      art.draw(ctx, typing, torn);
      if (screen.burning) drawFire(ctx, t, true);
      ctx.restore();
      // In front of it: the part still on its way in.
      if (n === at) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(view.left - 50, view.top - 50, hoop - view.left + 50, 950 - view.top);
        ctx.clip();
        rider();
        ctx.restore();
        // Clear of the phone altogether, so nothing covers him.
        if (x - hoop > 560) rider();
      }
      ctx.save();
      ctx.translate(hoop, GROUND - HOOP_MIDDLE);
      if (torn) drawScraps(ctx, colours, screen, gone + 0.2, t);
      ctx.restore();
    }
    const current = at === -1 ? undefined : HOOPS[at];
    if (current === undefined || !near(current)) rider();

    dust.draw(ctx, colours, seconds);
    drawConfetti(ctx, colours, view, t, smooth(3.72, 3.98, seen));

    // Streaks when you scroll hard.
    const rush = calm ? 0 : smooth(1500, 5200, Math.abs(speed)) * (seen > 0.05 ? 1 : 0);
    if (rush > 0) {
      ctx.fillStyle = colours.white;
      ctx.globalAlpha = rush * 0.7;
      for (let n = 0; n < 26; n++) {
        const long = 90 + scatter(n + 3) * 260 * rush;
        const wrap = across + long;
        const from = (((scatter(n) * wrap - now * (1.6 + scatter(n + 7))) % wrap) + wrap) % wrap;
        ctx.fillRect(
          view.left + from - long,
          view.top + scatter(n + 12) * (760 - view.top),
          long,
          3,
        );
      }
      ctx.globalAlpha = 1;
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
  const move = (event: PointerEvent): void => {
    if (event.pointerType === "touch") return;
    point.x = ((event.clientX / innerWidth) * 2 - 1) * (isMirrored ? -1 : 1);
    point.y = (event.clientY / innerHeight) * 2 - 1;
  };
  const onScroll = (): void => {
    if (calm) paint(performance.now());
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
  addEventListener("pointermove", move, { passive: true });
  addEventListener("scroll", onScroll, { passive: true });
  // The screens have words painted on them, so repaint once the real fonts are here.
  void Promise.all([
    document.fonts.load('400 34px "Bowlby One"'),
    document.fonts.load('800 31px "Figtree Variable"'),
  ]).then(() => {
    fit();
    paint(performance.now());
  });
  fit();

  return {
    setShow(next) {
      time = next;
      prepare();
      paint(performance.now());
    },
    flip() {
      if (calm) return;
      flipping = true;
      clock = 0;
    },
    stop() {
      onStage = false;
      cancelAnimationFrame(request);
      sizes.disconnect();
      sight.disconnect();
      removeEventListener("pointermove", move);
      removeEventListener("scroll", onScroll);
    },
  };
}
