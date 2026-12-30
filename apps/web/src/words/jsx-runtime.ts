import { Fragment, jsx as make, jsxs as makeAll } from "react/jsx-runtime";
import { inOurWords, type Make } from "./translated.ts";

export { Fragment };
export const jsx: Make = (type, props, key) => make(type, inOurWords(type, props), key);
export const jsxs: Make = (type, props, key) => makeAll(type, inOurWords(type, props), key);
