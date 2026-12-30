import { useEffect, useRef } from "react";
import type { Palette, ShowTime } from "../design/palette.ts";
import { startRideAlong, type Act, type RideAlong } from "../show/ride-along.ts";

interface ArenaProps {
  colours: Palette;
  show: ShowTime;
  act: Act;
  /** Goes up by one for every step. The rider jumps a phone for each. */
  jumps: number;
}

/** The painted arena behind a case. */
export function Arena({ colours, show, act, jumps }: ArenaProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ride = useRef<RideAlong>(null);
  const first = useRef({ colours, night: show === "night" });
  const jumped = useRef(jumps);

  useEffect(() => {
    if (!canvas.current) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    ride.current = startRideAlong({ canvas: canvas.current, calm, ...first.current });
    return () => ride.current?.stop();
  }, []);
  useEffect(() => ride.current?.setColours(colours, show === "night"), [colours, show]);
  useEffect(() => ride.current?.act(act), [act]);
  useEffect(() => {
    // Coming back to a visit that is already far along is not a reason to jump ten phones at once.
    if (jumps - jumped.current === 1) ride.current?.jump();
    jumped.current = jumps;
  }, [jumps]);

  return <canvas ref={canvas} aria-hidden="true" />;
}
