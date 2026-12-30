import { clamp, mix, smooth } from "./maths.ts";

export interface Camera {
  /** How big one show unit is. */
  size: number;
  /** Where the rider is across the screen, 0 to 1. */
  focus: number;
  /** The show unit at the bottom edge of the screen. */
  bottom: number;
}

/**
 * Where to point the camera for this size of screen. The opening jump is seen from further back, so
 * that it never covers the words, and `riding` (0 to 1) zooms in. The flags stay below the words
 * on every screen, which home.test.ts checks. `apart` is for words above the picture.
 */
export function aim(width: number, height: number, riding: number, apart = false): Camera {
  if (apart)
    return { size: clamp(Math.min(width / 760, height / 640), 0.3, 1), focus: 0.5, bottom: 800 };
  if (width > 760) {
    const ride = Math.min(width / 1280, height / 780);
    // How far the headline and the form reach from the left. The ramp starts to the right of them.
    const headline = clamp(Math.min(width * 0.05, height * 0.092), 38, 84);
    const words = width * 0.05 + Math.max(500, headline * 7.8);
    const opening = Math.min(ride, Math.max(0.6, (width * 0.74 - words) / 472));
    return {
      size: mix(opening, ride, riding),
      focus: mix(0.74, 0.664, riding),
      // A low screen has less sand.
      bottom: mix(752, 800, smooth(600, 900, height)),
    };
  }
  const opening = clamp(Math.min(width / 600, (height - 440) / 720), 0.3, 0.85);
  const ride = clamp(Math.min(width / 600, (height - 330) / 760), 0.3, 0.85);
  return { size: mix(opening, ride, riding), focus: 0.5, bottom: 800 };
}
