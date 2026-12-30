import { PRODUCT_NAME } from "@stunt-double/shared/product";
import type { MouseEvent } from "react";
import { goTo } from "../route.ts";
import type { ShowTime } from "./palette.ts";

interface TopProps {
  show: ShowTime;
  onShow: (show: ShowTime) => void;
  /** Whether the name leads back to the first page. */
  home?: boolean;
}

export function Top({ show, onShow, home = false }: TopProps) {
  const goHome = (event: MouseEvent): void => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    goTo("/");
  };
  return (
    <header className={home ? "top still" : "top"}>
      {home ? (
        <a className="wordmark" href="/" onClick={goHome}>
          {PRODUCT_NAME}
        </a>
      ) : (
        <span className="wordmark">{PRODUCT_NAME}</span>
      )}
      <button
        type="button"
        className="switch"
        onClick={() => onShow(show === "day" ? "night" : "day")}
      >
        {show === "day" ? "Night show" : "Day show"}
      </button>
    </header>
  );
}
