import { execFile } from "node:child_process";
import { promisify } from "node:util";

const LEASE_MINUTES = 10;

type Tell = (...args: string[]) => Promise<unknown>;
const tellSprite: Tell = (...args) =>
  promisify(execFile)("sprite-env", ["keep-awake", ...args], { timeout: 15_000 });

/**
 * A Sprite falls asleep when nobody is connected to it, even in the middle of a visit. This holds it
 * awake while there is work, so people can close the page and come back for the result.
 */
export function createKeepAwake(
  onProblem: (error: unknown) => void,
  tell: Tell = tellSprite,
): (active: number) => void {
  let renewing: NodeJS.Timeout | undefined;
  const hold = () => void tell("--for", `${LEASE_MINUTES}m`).catch(onProblem);
  return (active) => {
    if (active > 0 && !renewing) {
      hold();
      renewing = setInterval(hold, (LEASE_MINUTES * 60_000) / 2).unref();
    } else if (active === 0 && renewing) {
      clearInterval(renewing);
      renewing = undefined;
      void tell("--release").catch(onProblem);
    }
  };
}
