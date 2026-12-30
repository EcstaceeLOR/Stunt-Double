import type { Circle, CircleVisit, Invitation } from "@stunt-double/shared/circle";

/** What came back, or why not in words that can be shown. */
export type Answered<T> = { ok: T } | { no: string };

const SORRY = "That didn’t work. Try again in a minute.";

async function ask<T>(method: string, path: string, body?: object): Promise<Answered<T>> {
  try {
    const reply = await fetch(`/api/circles${path}`, {
      method,
      ...(body
        ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
        : {}),
    });
    const said = (reply.status === 204 ? null : await reply.json()) as T & { message?: string };
    return reply.ok ? { ok: said } : { no: said.message ?? SORRY };
  } catch {
    return { no: SORRY };
  }
}

export const myCircles = () => ask<Circle[]>("GET", "");
export const makeCircle = (name: string, as: string) =>
  ask<{ id: string }>("POST", "", { name, as });
export const invite = (id: string) =>
  ask<{ code: string; until: number }>("POST", `/${id}/invitation`);
export const stopInviting = (id: string) => ask<null>("DELETE", `/${id}/invitation`);
export const setAlerts = (id: string, on: boolean) => ask<null>("POST", `/${id}/alerts`, { on });
export const removeMember = (id: string, member: string) =>
  ask<null>("DELETE", `/${id}/members/${member}`);

export const invitation = (code: string) => ask<Invitation>("GET", `/invitations/${code}`);
export const join = (code: string, as: string) => ask<null>("POST", `/invitations/${code}`, { as });

export const showCircle = (
  id: string,
  how: { case: string; asks: boolean; withMessage: boolean },
) => ask<{ id: string }>("POST", `/${id}/visits`, how);
export const circleVisit = (visit: string) => ask<CircleVisit>("GET", `/visits/${visit}`);
export const takeDown = (visit: string) => ask<null>("DELETE", `/visits/${visit}`);
export const answer = (visit: string, text: string) =>
  ask<null>("POST", `/visits/${visit}/answers`, { text });
export const ring = (endpoint: string) => ask<null>("POST", "/bell", { endpoint });
