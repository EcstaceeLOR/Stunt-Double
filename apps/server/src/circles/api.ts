import type { CaseId, SharedVisit } from "@stunt-double/shared";
import {
  Alerts,
  Circle,
  CircleVisit,
  Invitation,
  Joining,
  NewAnswer,
  NewCircle,
  NewCircleVisit,
} from "@stunt-double/shared/circle";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { Account } from "../accounts/accounts.ts";
import { isPushService } from "../notices/push.ts";
import type { CaseStore } from "../store/case-store.ts";
import { CircleError, type Circles } from "./circles.ts";

export interface CircleApiOptions {
  circles: Circles;
  store: CaseStore;
  account: (c: Context) => Account | null;
  /** The case, if it belongs to whoever asks. Otherwise it doesn’t exist. */
  own: (c: Context, id: string) => CaseId;
  shared: (id: CaseId) => SharedVisit;
  media: (c: Context, id: CaseId) => Promise<Response> | Response;
  voice: (id: CaseId) => Promise<unknown>;
}

const Bell = z.strictObject({ endpoint: z.url().max(1000).refine(isPushService) });

/** Everything here needs an account, because a circle has to know who is in it. */
export function circleApi(options: CircleApiOptions): Hono {
  const { circles, store, shared } = options;
  const api = new Hono<{ Variables: { me: string } }>();

  api.use(async (c, next) => {
    const me = options.account(c);
    if (!me) return c.json({ error: "sign_in", message: "Sign in first." }, 401);
    c.set("me", me.id);
    await next();
  });
  const read = async <T>(c: Context, form: z.ZodType<T>): Promise<T> => {
    const input = form.safeParse(await c.req.json().catch(() => null));
    if (!input.success) throw new CircleError("That didn’t work. Check what you wrote.");
    return input.data;
  };

  const show = (id: string, name: string, me: string): Circle => {
    const place = circles.place(id, me);
    return Circle.parse({
      id,
      name,
      keeper: circles.isKeeper(place),
      invitedUntil: circles.isKeeper(place) ? circles.invitedUntil(id) : null,
      alerts: place.alerts,
      members: circles
        .members(id)
        .map((member) => ({ id: member.id, name: member.name, you: member.id === place.id })),
      visits: circles.wall(id, me).map((shown) => {
        const { address, verdict, runs } = shared(shown.caseId);
        const pictures = runs.at(-1)?.media.filter(({ kind }) => kind === "screenshot") ?? [];
        const turn = runs.at(-1)?.steps.find((step) => step.id === verdict?.turningPoint);
        return {
          id: shown.id,
          from: shown.member === place.id ? null : shown.from,
          asks: shown.asks,
          answers: circles.answers(shown.id).length,
          at: shown.at,
          address,
          outcome: verdict?.outcome ?? null,
          headline: verdict?.headline ?? null,
          picture: (pictures.find(({ at }) => at === turn?.at) ?? pictures.at(-1))?.id ?? null,
        };
      }),
    });
  };

  api.get("/", (c) => {
    const me = c.get("me");
    return c.json(circles.of(me).map(({ id, name }) => show(id, name, me)));
  });
  api.post("/", async (c) => {
    const { name, as } = await read(c, NewCircle);
    return c.json({ id: circles.make(c.get("me"), name, as) }, 201);
  });
  api.post("/bell", async (c) => {
    circles.ring(c.get("me"), (await read(c, Bell)).endpoint);
    return c.body(null, 204);
  });

  api.get("/invitations/:code", (c) => {
    const { id, name } = circles.invitedTo(c.req.param("code"));
    const members = circles.members(id);
    return c.json(
      Invitation.parse({
        circle: name,
        members: members.map((member) => member.name),
        joined: members.some(({ account }) => account === c.get("me")),
      }),
    );
  });
  api.post("/invitations/:code", async (c) => {
    circles.join(c.req.param("code"), c.get("me"), (await read(c, Joining)).as);
    return c.body(null, 204);
  });

  api.get("/visits/:visit", (c) => {
    const found = circles.shown(c.req.param("visit"), c.get("me"));
    const me = circles.place(found.circle, c.get("me"));
    const from = (member: string, name: string) => (member === me.id ? null : name);
    return c.json(
      CircleVisit.parse({
        circle: circles.of(c.get("me")).find(({ id }) => id === found.circle)?.name,
        from: from(found.member, found.from),
        asks: found.asks,
        message: found.withMessage ? store.getCase(found.caseId).message : null,
        answers: circles
          .answers(found.id)
          .map(({ member, from: name, text, at }) => ({ from: from(member, name), text, at })),
        visit: shared(found.caseId),
      }),
    );
  });
  const caseIn = (c: Context<{ Variables: { me: string } }>): CaseId =>
    circles.shown(c.req.param("visit") ?? "", c.get("me")).caseId;
  api.get("/visits/:visit/media/:media", (c) => options.media(c, caseIn(c)));
  api.get("/visits/:visit/voice", async (c) => c.json(await options.voice(caseIn(c))));
  api.delete("/visits/:visit", (c) => {
    circles.hide(c.req.param("visit"), c.get("me"));
    return c.body(null, 204);
  });
  api.post("/visits/:visit/answers", async (c) => {
    circles.answer(c.req.param("visit"), c.get("me"), (await read(c, NewAnswer)).text);
    return c.body(null, 204);
  });

  api.post("/:id/invitation", (c) => c.json(circles.invite(c.req.param("id"), c.get("me")), 201));
  api.delete("/:id/invitation", (c) => {
    circles.stopInviting(c.req.param("id"), c.get("me"));
    return c.body(null, 204);
  });
  api.post("/:id/alerts", async (c) => {
    circles.setAlerts(c.req.param("id"), c.get("me"), (await read(c, Alerts)).on);
    return c.body(null, 204);
  });
  api.delete("/:id/members/:member", (c) => {
    circles.remove(c.req.param("id"), c.get("me"), c.req.param("member"));
    return c.body(null, 204);
  });
  api.post("/:id/visits", async (c) => {
    const { case: wanted, ...how } = await read(c, NewCircleVisit);
    const id = options.own(c, wanted);
    if (!store.verdict(id)) throw new CircleError("Wait until the Double is back.");
    return c.json({ id: circles.show(c.req.param("id"), c.get("me"), id, how) }, 201);
  });

  return api as unknown as Hono;
}
