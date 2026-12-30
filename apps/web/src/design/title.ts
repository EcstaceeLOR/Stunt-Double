import { PRODUCT_NAME } from "@stunt-double/shared/product";
import { useEffect } from "react";
import { say } from "../words/language.ts";

/** Names the browser tab, which is also the first thing a screen reader says about a page. */
export function useTitle(title: string): void {
  useEffect(() => {
    document.title = `${say(title).replace(/\.$/, "")} | ${PRODUCT_NAME}`;
    return () => {
      document.title = say(`${PRODUCT_NAME}: it gets scammed so you don’t`);
    };
  }, [title]);
}
