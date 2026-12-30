import { PRODUCT_NAME } from "@stunt-double/shared/product";
import { useEffect } from "react";

/** Names the browser tab, which is also the first thing a screen reader says about a page. */
export function useTitle(title: string): void {
  useEffect(() => {
    document.title = `${title.replace(/\.$/, "")} | ${PRODUCT_NAME}`;
    return () => {
      document.title = `${PRODUCT_NAME}: it gets scammed so you don’t`;
    };
  }, [title]);
}
