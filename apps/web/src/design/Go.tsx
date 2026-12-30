import type { AnchorHTMLAttributes, MouseEvent } from "react";
import { goTo } from "../route.ts";

interface GoProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  to: string;
}

/** A link to another page of ours, which opens without loading everything again. */
export function Go({ to, ...rest }: GoProps) {
  const follow = (event: MouseEvent): void => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    goTo(to);
  };
  return <a href={to} onClick={follow} {...rest} />;
}
