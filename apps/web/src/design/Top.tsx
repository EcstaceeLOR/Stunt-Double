import { PRODUCT_NAME } from "@stunt-double/shared/product";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Go } from "./Go.tsx";
import type { ShowTime } from "./palette.ts";

interface TopProps {
  show: ShowTime;
  onShow: (show: ShowTime) => void;
  /** On the first page the name leads back to its start, instead of opening it again. */
  onHome?: () => void;
}

/** The name and the switch. They stay in the same place on every page, however far down you are. */
export function Top({ show, onShow, onHome }: TopProps) {
  const bar = useRef<HTMLElement>(null);
  const [covering, setCovering] = useState(false);
  // With large letters it gets higher, and every page starts below it.
  useLayoutEffect(() => {
    const parts = [...(bar.current?.children ?? [])] as HTMLElement[];
    const measure = (): void => {
      const high = Math.max(...parts.map((part) => part.offsetHeight));
      document.documentElement.style.setProperty("--top", `${high + 28}px`);
    };
    measure();
    const sizes = new ResizeObserver(measure);
    for (const part of parts) sizes.observe(part);
    return () => sizes.disconnect();
  }, []);
  useEffect(() => {
    const look = (): void => {
      // During the ride there is only sky behind it. Anywhere else, words can slide under it.
      const sky = document.querySelector(".stage")?.getBoundingClientRect().top ?? -scrollY;
      setCovering(sky < -4);
    };
    look();
    addEventListener("scroll", look, { passive: true });
    addEventListener("resize", look);
    return () => {
      removeEventListener("scroll", look);
      removeEventListener("resize", look);
    };
  }, []);
  return (
    <header className={covering ? "top covering" : "top"} ref={bar}>
      <Go className="wordmark" to="/" {...(onHome ? { onGo: onHome } : {})}>
        {PRODUCT_NAME}
      </Go>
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
