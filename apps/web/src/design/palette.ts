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
  stand: string;
  standRail: string;
  crowd: string[];
  far: string;
  ground: string;
  groundLow: string;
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
    stand: "#4f93d8",
    standRail: "#e9f5fd",
    crowd: ["#2f62ad", "#f08a80", "#ffe19a", "#f4faff", "#2b4a8f"],
    far: "#f7a93b",
    ground: "#ffc72c",
    groundLow: "#f5b01a",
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
    stand: "#1a2263",
    standRail: "#6470c4",
    crowd: ["#39459c", "#a8476a", "#b8964e", "#aab6ee", "#27317c"],
    far: "#a8551f",
    ground: "#d98a1f",
    groundLow: "#bb7112",
    shadow: "rgba(40,14,0,0.42)",
    white: "#ffffff",
    shade: "#b9c4ea",
    blue: "#3f6cf0",
    yellow: "#ffc72c",
  },
};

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
