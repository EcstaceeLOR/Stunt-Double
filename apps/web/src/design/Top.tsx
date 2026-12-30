import { PRODUCT_NAME } from "@stunt-double/shared/product";
import { Go } from "./Go.tsx";
import type { ShowTime } from "./palette.ts";

interface TopProps {
  show: ShowTime;
  onShow: (show: ShowTime) => void;
  /** Whether the name leads back to the first page. */
  home?: boolean;
}

export function Top({ show, onShow, home = false }: TopProps) {
  return (
    <header className={home ? "top still" : "top"}>
      {home ? (
        <Go className="wordmark" to="/">
          {PRODUCT_NAME}
        </Go>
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
