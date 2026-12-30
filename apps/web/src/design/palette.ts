/** Every colour in the product. The page and the painted show both read from here. */
export interface Palette {
  /** Sky, top to bottom. Text sits on this. */
  sky: [string, string];
  rays: string;
  cloud: string;
  ink: string;
  /** Headlines and body text placed on the sky. */
  onSky: string;
  red: string;
  redDark: string;
  onRed: string;
  /** The main button, which has to stand out from every sky. */
  go: string;
  goDark: string;
  onGo: string;
  stand: string;
  standRail: string;
  crowd: string[];
  far: string;
  ground: string;
  groundLow: string;
  /** Where the ground carries on down the page, with text on it. */
  field: string;
  onField: string;
  shadow: string;
  white: string;
  shade: string;
  blue: string;
  yellow: string;
}

export type ShowTime = "day" | "night";

export const palettes: Record<ShowTime, Palette> = {
  day: {
    sky: ["#58bcf0", "#b9e6fb"],
    rays: "rgba(255,255,255,0.2)",
    cloud: "#ffffff",
    ink: "#10235a",
    onSky: "#10235a",
    red: "#d7142a",
    redDark: "#a00c1d",
    onRed: "#ffffff",
    go: "#d7142a",
    goDark: "#a00c1d",
    onGo: "#ffffff",
    stand: "#4f93d8",
    standRail: "#e9f5fd",
    crowd: ["#2f62ad", "#f08a80", "#ffe19a", "#f4faff", "#2b4a8f"],
    far: "#f7a93b",
    ground: "#ffc72c",
    groundLow: "#f5b01a",
    field: "#ffc72c",
    onField: "#10235a",
    shadow: "rgba(138,84,0,0.32)",
    white: "#ffffff",
    shade: "#cbdaf0",
    blue: "#2456d6",
    yellow: "#ffc72c",
  },
  night: {
    sky: ["#0a1240", "#3a3a93"],
    rays: "rgba(255,255,255,0.045)",
    cloud: "#4a4da6",
    ink: "#0a1238",
    onSky: "#ffffff",
    red: "#d7142a",
    redDark: "#8f0a1a",
    onRed: "#ffffff",
    go: "#d7142a",
    goDark: "#8f0a1a",
    onGo: "#ffffff",
    stand: "#1a2263",
    standRail: "#6470c4",
    crowd: ["#39459c", "#a8476a", "#b8964e", "#aab6ee", "#27317c"],
    far: "#a8551f",
    ground: "#d98a1f",
    groundLow: "#bb7112",
    field: "#6b3c08",
    onField: "#ffffff",
    shadow: "rgba(40,14,0,0.42)",
    white: "#ffffff",
    shade: "#b9c4ea",
    blue: "#3f6cf0",
    yellow: "#ffc72c",
  },
};

/** How the sky changes with the verdict. Blue is only the ordinary sky, never a promise. */
export type Mood = "ordinary" | "scam" | "very_suspicious" | "could_not_tell";

const onRedSky = { onSky: "#ffffff", go: "#ffc72c", goDark: "#c48800", onGo: "#10235a" };
// White words sit on these skies, so nothing behind them may be light.
const stormy = { rays: "rgba(92,0,16,0.24)", cloud: "#9b0a20" };
const moods: Record<Exclude<Mood, "ordinary">, Record<ShowTime, Partial<Palette>>> = {
  scam: {
    day: { sky: ["#c9102a", "#d62a30"], ...onRedSky, ...stormy },
    night: { sky: ["#4d0613", "#a01228"], ...onRedSky, cloud: "#7a1026" },
  },
  very_suspicious: {
    day: { sky: ["#ff9f1c", "#ffd166"], onSky: "#10235a" },
    night: { sky: ["#4a2206", "#a14a0c"], onSky: "#ffffff", cloud: "#7a3a0c" },
  },
  could_not_tell: {
    day: { sky: ["#b3a4e6", "#ded6f7"], onSky: "#10235a" },
    night: { sky: ["#271a55", "#5b479f"], onSky: "#ffffff" },
  },
};

const mixed = new Map<string, Palette>();
/** The same object every time, so nothing is repainted without a reason. */
export function inMood(mood: Mood, show: ShowTime): Palette {
  if (mood === "ordinary") return palettes[show];
  const key = `${mood} ${show}`;
  const colours = mixed.get(key) ?? { ...palettes[show], ...moods[mood][show] };
  mixed.set(key, colours);
  return colours;
}

/** What you get to see when one colour lies over another. */
export function blend(under: string, over: string, share: number): string {
  const mixed = [1, 3, 5].map((from) => {
    const [a, b] = [under, over].map((hex) => Number.parseInt(hex.slice(from, from + 2), 16));
    return Math.round((a ?? 0) * (1 - share) + (b ?? 0) * share);
  });
  return `#${mixed.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

/** WCAG contrast between two #rrggbb colours. */
export function contrast(a: string, b: string): number {
  const light = (hex: string): number => {
    const channel = (from: number): number => {
      const value = Number.parseInt(hex.slice(from, from + 2), 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  };
  const [x, y] = [light(a), light(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
