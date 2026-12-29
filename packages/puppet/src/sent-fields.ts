/** The names of the fields in a request body. Values are never kept, only what was handed over. */
export function sentFields(body: string | null, contentType: string): string[] {
  if (!body) return [];
  const names = contentType.includes("json")
    ? jsonKeys(body)
    : contentType.includes("multipart/form-data")
      ? Array.from(body.matchAll(/\bname="([^"\r\n]{1,200})"/g), (m) => m[1] ?? "")
      : contentType.includes("x-www-form-urlencoded")
        ? [...new URLSearchParams(body).keys()]
        : [];
  return [...new Set(names)]
    .filter(Boolean)
    .map((name) => name.slice(0, 100))
    .slice(0, 60);
}

function jsonKeys(body: string): string[] {
  try {
    const names: string[] = [];
    const visit = (value: unknown, depth: number): void => {
      if (typeof value !== "object" || value === null || depth > 3) return;
      for (const [key, inner] of Object.entries(value).slice(0, 60)) {
        if (!Array.isArray(value)) names.push(key);
        visit(inner, depth + 1);
      }
    };
    visit(JSON.parse(body), 0);
    return names;
  } catch {
    return [];
  }
}
