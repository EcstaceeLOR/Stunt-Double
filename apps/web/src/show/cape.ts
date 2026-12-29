import { mix, times } from "./maths.ts";

/** A small piece of cloth, pinned along one edge to the rider’s back and pulled about by the wind. */
interface Knot {
  x: number;
  y: number;
  oldX: number;
  oldY: number;
}

const LENGTH = 9;
const WIDTH = 4;
const STEP = 1 / 60;
const LINK = 16;

export interface Pins {
  neck: { x: number; y: number };
  waist: { x: number; y: number };
}

export interface Cape {
  /** `wind` is how hard the air pushes backwards, in show units a second. */
  move(seconds: number, pins: Pins, wind: number, time: number): void;
  draw(ctx: CanvasRenderingContext2D, light: string, dark: string): void;
}

const pull = (a: Knot, b: Knot, rest: number, holdA: boolean): void => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const far = Math.hypot(dx, dy) || 0.001;
  const share = (far - rest) / far;
  const give = holdA ? 1 : 0.5;
  if (!holdA) {
    a.x += dx * share * 0.5;
    a.y += dy * share * 0.5;
  }
  b.x -= dx * share * give;
  b.y -= dy * share * give;
};

export function makeCape(pins: Pins): Cape {
  const columns = times(LENGTH, (i) =>
    times(WIDTH, (j): Knot => {
      const x = mix(pins.neck.x, pins.waist.x, j / (WIDTH - 1)) - i * LINK;
      const y = mix(pins.neck.y, pins.waist.y, j / (WIDTH - 1));
      return { x, y, oldX: x, oldY: y };
    }),
  );
  let spare = 0;

  const pin = (at: Pins): void =>
    columns[0]?.forEach((knot, j) => {
      knot.x = knot.oldX = mix(at.neck.x, at.waist.x, j / (WIDTH - 1));
      knot.y = knot.oldY = mix(at.neck.y, at.waist.y, j / (WIDTH - 1));
    });

  const step = (at: Pins, wind: number, time: number): void => {
    columns.forEach((column, i) => {
      if (i === 0) return;
      const ripple = Math.sin(time * 11 - i * 0.95) + 0.5 * Math.sin(time * 17.3 - i * 1.6);
      column.forEach((knot, j) => {
        const vx = (knot.x - knot.oldX) * 0.955;
        const vy = (knot.y - knot.oldY) * 0.955;
        knot.oldX = knot.x;
        knot.oldY = knot.y;
        const flutter = ripple * wind * (0.7 + i * 0.13) + Math.sin(time * 6 + j) * 60;
        knot.x += vx - wind * 1.25 * STEP * STEP;
        knot.y += vy + (420 - wind * 0.22 + flutter) * STEP * STEP;
      });
    });
    pin(at);
    // The cloth widens towards the hem.
    const across = Math.hypot(at.waist.x - at.neck.x, at.waist.y - at.neck.y) / (WIDTH - 1);
    for (let pass = 0; pass < 5; pass++) {
      columns.forEach((column, i) => {
        const next = columns[i + 1];
        column.forEach((knot, j) => {
          const behind = next?.[j];
          const below = column[j + 1];
          if (behind) pull(knot, behind, LINK, i === 0);
          if (below && i > 0) pull(knot, below, across * (1 + i * 0.075), false);
        });
      });
    }
  };

  return {
    move(seconds, at, wind, time) {
      spare = Math.min(spare + seconds, STEP * 4);
      while (spare >= STEP) {
        spare -= STEP;
        step(at, wind, time);
      }
      pin(at);
    },
    draw(ctx, light, dark) {
      const edge = (row: number): Knot[] => columns.flatMap((column) => column[row] ?? []);
      const trace = (knots: Knot[], first: boolean): void => {
        knots.forEach((knot, n) => {
          const before = knots[n - 1];
          if (!before) {
            if (first) ctx.moveTo(knot.x, knot.y);
            else ctx.lineTo(knot.x, knot.y);
          } else
            ctx.quadraticCurveTo(
              before.x,
              before.y,
              (before.x + knot.x) / 2,
              (before.y + knot.y) / 2,
            );
        });
        const last = knots.at(-1);
        if (last) ctx.lineTo(last.x, last.y);
      };
      const top = edge(0);
      const bottom = edge(WIDTH - 1);
      const hem = columns.at(-1) ?? [];
      ctx.beginPath();
      trace(top, true);
      for (const knot of hem) ctx.lineTo(knot.x, knot.y);
      trace([...bottom].reverse(), false);
      ctx.closePath();
      ctx.fillStyle = light;
      ctx.fill();
      // Folds: wherever the cloth turns down and away from the light it goes darker.
      const middle = columns.map((column) => {
        const [a, d] = [column[0], column[WIDTH - 1]];
        return a && d ? { x: (a.x + d.x) / 2, y: (a.y + d.y) / 2 } : { x: 0, y: 0 };
      });
      const start = middle[0];
      const end = middle.at(-1);
      if (!start || !end) return;
      const folds = ctx.createLinearGradient(start.x, start.y, end.x, end.y);
      middle.forEach((spot, i) => {
        const next = middle[i + 1];
        const slope = next ? Math.atan2(next.y - spot.y, Math.abs(spot.x - next.x) + 1) : 0.2;
        const much = Math.min(1, Math.max(0, 0.28 + slope * 1.15));
        folds.addColorStop(
          i / (LENGTH - 1),
          dark +
            Math.round(much * 255)
              .toString(16)
              .padStart(2, "0"),
        );
      });
      ctx.fillStyle = folds;
      ctx.fill();
    },
  };
}
