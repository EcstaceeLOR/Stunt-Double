import type { ElementType, Key } from "react";
import { isEnglish, say } from "./language.ts";

export type Props = Record<string, unknown>;
export type Make = (type: ElementType, props: Props, key?: Key) => unknown;

/** What people hear or see of an element besides what’s in it. */
const READ_OUT = [
  "alt",
  "aria-description",
  "aria-label",
  "aria-valuetext",
  "placeholder",
  "title",
];
/** Stands for an element among the words of a sentence, so that a translation can move it. */
const FIRST_MARK = 0xe000;
const MARKS = /([\u{E000}-\u{E0FF}])/u;

/**
 * Every element of every page is made here, and its words are said in the right language. What
 * comes from somewhere else, such as a scammer’s email, has `translate="no"` and is left alone.
 */
export function inOurWords(type: ElementType, props: Props): Props {
  // A component passes its words on to elements, and that’s where they are translated.
  const isElement = typeof type === "string" || typeof type === "symbol";
  if (isEnglish || !isElement || props["translate"] === "no") return props;
  const changed: Props = { ...props };
  for (const name of READ_OUT) {
    const text = props[name];
    if (typeof text === "string") changed[name] = say(text);
  }
  const { children } = props;
  if (typeof children === "string") changed["children"] = say(children);
  else if (Array.isArray(children)) changed["children"] = sentence(children as unknown[]);
  return changed;
}

function sentence(children: unknown[]): unknown[] {
  if (!children.some((child) => typeof child === "string") || children.length > 0xff)
    return children;
  const text = children
    .map((child, n) =>
      typeof child === "string" || typeof child === "number"
        ? String(child)
        : String.fromCharCode(FIRST_MARK + n),
    )
    .join("");
  return say(text)
    .split(MARKS)
    .map((part) => (MARKS.test(part) ? children[part.charCodeAt(0) - FIRST_MARK] : part));
}
