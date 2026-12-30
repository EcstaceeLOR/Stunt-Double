/** Whether what Fly has says at least everything we want. It adds fields of its own. */
export function same(actual: unknown, wanted: unknown): boolean {
  if (typeof wanted !== "object" || wanted === null) return actual === wanted;
  if (typeof actual !== "object" || actual === null) return false;
  if (Array.isArray(wanted) && (!Array.isArray(actual) || actual.length !== wanted.length))
    return false;
  return Object.entries(wanted).every(([key, value]) =>
    same((actual as Record<string, unknown>)[key], value),
  );
}
