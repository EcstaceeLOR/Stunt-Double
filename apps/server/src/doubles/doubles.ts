import { randomBytes } from "node:crypto";
import { DOUBLE_NAME_PREFIX } from "@stunt-double/shared/sprites";
import type { Double } from "../agent/visit.ts";

/** Where fresh computers come from, and go. */
export interface Doubles {
  /** The saved state that the next Double will be a copy of. */
  template(): Promise<string>;
  copy(name: string, template: string): Promise<void>;
  /** Waits until the Double's browser service answers, and claims it for this one visit. */
  wake(name: string, signal: AbortSignal): Promise<Double>;
  /** The names of all Doubles there are. */
  list(): Promise<string[]>;
  /** Succeeds when the Double is gone, also if it never existed. */
  destroy(name: string): Promise<void>;
}

/** Random, so that no two visits can ever end up on the same Double. */
export const newDoubleName = (): string => DOUBLE_NAME_PREFIX + randomBytes(8).toString("hex");
