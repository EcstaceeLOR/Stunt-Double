import { Fragment, jsxDEV as make } from "react/jsx-dev-runtime";
import { inOurWords } from "./translated.ts";

export { Fragment };
export const jsxDEV: typeof make = (type, props, ...more) =>
  make(type, inOurWords(type, props as Record<string, unknown>), ...more);
