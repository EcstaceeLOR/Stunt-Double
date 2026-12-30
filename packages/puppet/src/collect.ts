import type { PageElement } from "@stunt-double/shared";

export type FoundElement = Omit<PageElement, "ref" | "frame">;

/**
 * Runs inside the page, so it must be self-contained. Finds what a visitor could use, without
 * changing the page. Hostile pages can lie here, which is why the result is validated afterwards.
 */
export function collectElements(limit: number): { found: FoundElement[]; nodes: Element[] } {
  const SELECTOR =
    "a[href], button, input, select, textarea, summary, [role=button], [role=link], [contenteditable=true], [onclick]";
  const nodes: Element[] = [];
  const found: FoundElement[] = [];

  const clean = (text: string | null | undefined, max: number) =>
    (text ?? "").replace(/\s+/g, " ").trim().slice(0, max);

  const labelOf = (el: Element): string => {
    const input = el as HTMLInputElement;
    const labelled = el
      .getAttribute("aria-labelledby")
      ?.split(/\s+/)
      .map((id) => el.ownerDocument.getElementById(id)?.textContent ?? "")
      .join(" ");
    const isButtonInput = ["submit", "button", "reset"].includes(input.type);
    return (
      clean(el.getAttribute("aria-label"), 200) ||
      clean(labelled, 200) ||
      clean(Array.from(input.labels ?? [], (l) => l.textContent).join(" "), 200) ||
      clean(isButtonInput ? input.value : "", 200) ||
      clean(el.getAttribute("placeholder"), 200) ||
      clean(el.tagName === "SELECT" ? "" : el.textContent, 200) ||
      clean(el.querySelector("img")?.getAttribute("alt"), 200) ||
      clean(el.getAttribute("title") ?? el.getAttribute("name") ?? el.id, 200)
    );
  };

  const visit = (root: Document | ShadowRoot): void => {
    for (const el of root.querySelectorAll("*")) {
      if (nodes.length >= limit) return;
      if (el.shadowRoot) visit(el.shadowRoot);
      if (!el.matches(SELECTOR)) continue;
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (box.width < 2 || box.height < 2 || style.visibility === "hidden") continue;
      if (Number(style.opacity) < 0.05) continue;

      const tag = el.tagName;
      const input = el as HTMLInputElement;
      const type = tag === "INPUT" ? input.type : tag === "TEXTAREA" ? "textarea" : null;
      if (type === "hidden") continue;
      const isChoice = type === "checkbox" || type === "radio";
      const isButton = ["submit", "button", "reset", "image"].includes(type ?? "");
      nodes.push(el);
      found.push({
        role:
          tag === "SELECT"
            ? "menu"
            : isChoice
              ? "choice"
              : (type && !isButton) || el.hasAttribute("contenteditable")
                ? "field"
                : tag === "A"
                  ? "link"
                  : "button",
        label: labelOf(el),
        inputType: type,
        autocomplete: clean(el.getAttribute("autocomplete"), 60) || null,
        maxLength: input.maxLength > 0 ? input.maxLength : null,
        required: input.required || el.getAttribute("aria-required") === "true",
        filled: isChoice ? input.checked : type !== null && !isButton && input.value.length > 0,
        disabled: input.disabled || el.getAttribute("aria-disabled") === "true",
        onScreen: box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth,
        box: { x: box.x, y: box.y, width: box.width, height: box.height },
        options:
          tag === "SELECT"
            ? Array.from((el as HTMLSelectElement).options, (o) => clean(o.text, 100)).slice(0, 40)
            : [],
        leadsTo: tag === "A" ? clean((el as HTMLAnchorElement).href, 500) || null : null,
      });
    }
  };
  visit(document);
  return { found, nodes };
}
