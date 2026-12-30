import { isCalm } from "../design/settings.ts";

let request = 0;

export function stopRiding(): void {
  cancelAnimationFrame(request);
  for (const event of ["wheel", "touchstart", "keydown"]) removeEventListener(event, stopRiding);
}

/** Scrolls the page at a steady speed. Any scroll, touch or key press gives control straight back. */
export function rideTo(to: number, milliseconds: number): void {
  stopRiding();
  if (isCalm()) {
    scrollTo({ top: to, behavior: "instant" });
    return;
  }
  const from = scrollY;
  const start = performance.now();
  // Gets up to speed over the first tenth, and slows over the last.
  const edge = 0.1;
  const share = (t: number): number => {
    const top = 1 / (1 - edge);
    if (t < edge) return (top * t * t) / (2 * edge);
    if (t > 1 - edge) return 1 - (top * (1 - t) ** 2) / (2 * edge);
    return top * (t - edge / 2);
  };
  const go = (now: number): void => {
    const t = Math.min(1, Math.max(0, (now - start) / milliseconds));
    scrollTo({ top: from + (to - from) * share(t), behavior: "instant" });
    if (t < 1) request = requestAnimationFrame(go);
    else stopRiding();
  };
  request = requestAnimationFrame(go);
  for (const event of ["wheel", "touchstart", "keydown"])
    addEventListener(event, stopRiding, { passive: true });
}
