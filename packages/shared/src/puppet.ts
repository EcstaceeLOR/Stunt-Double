import { z } from "zod";

/** The messages Home and a Double exchange. The Double accepts nothing outside this file. */

export const Device = z.enum(["phone", "other_phone", "desktop"]);
export type Device = z.infer<typeof Device>;

export const VisitRequest = z.strictObject({
  url: z.url({ protocol: /^https?$/ }).max(4096),
  device: Device,
  locale: z.string().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/),
  timezone: z
    .string()
    .regex(/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/)
    .max(60),
});
export type VisitRequest = z.infer<typeof VisitRequest>;

const ref = z.string().regex(/^e\d{1,4}$/);

export const PuppetAction = z.discriminatedUnion("do", [
  z.strictObject({ do: z.literal("click"), ref }),
  z.strictObject({ do: z.literal("type"), ref, text: z.string().max(200) }),
  z.strictObject({ do: z.literal("select"), ref, option: z.string().max(200) }),
  z.strictObject({ do: z.literal("scroll"), direction: z.enum(["up", "down"]) }),
  z.strictObject({ do: z.literal("back") }),
  z.strictObject({ do: z.literal("wait"), seconds: z.number().min(0).max(5) }),
]);
export type PuppetAction = z.infer<typeof PuppetAction>;

/** Where something is on the visible part of the page, in the same pixels as the screenshot. */
export const Box = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().nonnegative(),
  height: z.number().nonnegative(),
});
export type Box = z.infer<typeof Box>;

export const PageElement = z.object({
  ref,
  role: z.enum(["link", "button", "field", "choice", "menu"]),
  label: z.string().max(200),
  /** For fields: the input type, autocomplete hint and length limit, which reveal what is wanted. */
  inputType: z.string().max(40).nullable(),
  autocomplete: z.string().max(60).nullable(),
  maxLength: z.number().int().positive().nullable(),
  required: z.boolean(),
  filled: z.boolean(),
  disabled: z.boolean(),
  onScreen: z.boolean(),
  /** Unknown for anything on a page inside this one. */
  box: Box.nullable(),
  options: z.array(z.string().max(100)).max(40),
  /** For links: the address behind it, whatever its label says. */
  leadsTo: z.string().max(500).nullable(),
  /** The address of the page inside this one that the element belongs to, if any. */
  frame: z.string().max(500).nullable(),
});
export type PageElement = z.infer<typeof PageElement>;

const at = z.number().int().nonnegative();
const shortUrl = z.string().max(4096);

export const PuppetEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("page"), at, url: shortUrl, status: z.number().int().nullable() }),
  z.object({ type: z.literal("redirect"), at, from: shortUrl, to: shortUrl }),
  z.object({ type: z.literal("new_tab"), at, url: shortUrl }),
  z.object({
    type: z.literal("sent"),
    at,
    to: shortUrl,
    method: z.string().max(10),
    fields: z.array(z.string().max(100)).max(60),
  }),
  z.object({
    type: z.literal("dialog"),
    at,
    kind: z.string().max(20),
    message: z.string().max(1000),
  }),
  z.object({
    type: z.literal("download"),
    at,
    name: z.string().max(200),
    sha256: z.string().length(64).nullable(),
    bytes: z.number().int().nonnegative().nullable(),
  }),
  z.object({
    type: z.literal("refused_connection"),
    at,
    host: z.string().max(260),
    why: z.string().max(100),
  }),
]);
export type PuppetEvent = z.infer<typeof PuppetEvent>;

export const Observation = z.object({
  at,
  url: shortUrl,
  title: z.string().max(500),
  text: z.string().max(8000),
  elements: z.array(PageElement).max(150),
  tabs: z.number().int().nonnegative(),
  canScrollDown: z.boolean(),
  /** JPEG, base64. Null when the page would not hold still long enough to capture. */
  screenshot: z.string().max(4_000_000).nullable(),
  /** Set when the last action did not work, in words the agent can use. */
  problem: z.string().max(300).nullable(),
  events: z.array(PuppetEvent).max(500),
});
export type Observation = z.infer<typeof Observation>;

export const Recording = z.object({ file: z.string().regex(/^video-\d+\.webm$/), at });
export type Recording = z.infer<typeof Recording>;

export const VisitSummary = z.object({
  at,
  events: z.array(PuppetEvent).max(5000),
  recordings: z.array(Recording).max(20),
});
export type VisitSummary = z.infer<typeof VisitSummary>;

export const RUN_SECRET_HEADER = "x-run-secret";
export const PUPPET_PORT = 7070;
