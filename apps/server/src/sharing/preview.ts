import type { SharedVisit } from "@stunt-double/shared";
import { PRODUCT_NAME, TAGLINE } from "@stunt-double/shared/product";
import { OUTCOME_NAMES } from "@stunt-double/shared/words";

/** What a chat app shows under a link. */
export interface Preview {
  title: string;
  description: string;
  /** One of the ready-made pictures. The scam’s own page is never used to advertise itself. */
  image: string;
}

export const HOME_PREVIEW: Preview = {
  title: `${PRODUCT_NAME}. ${TAGLINE}`,
  description:
    "Got a link or message you don’t trust? Stunt Double taps it for you, on a computer we throw away, and films what happens.",
  image: "home",
};

export const previewOf = ({ verdict, address }: SharedVisit): Preview =>
  verdict
    ? {
        title: `${OUTCOME_NAMES[verdict.outcome]}: ${address}`,
        description: `${verdict.headline} Watch what happened when our Double tapped the link.`,
        image: verdict.outcome,
      }
    : HOME_PREVIEW;

const SPECIAL: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const plain = (text: string): string => text.replace(/[&<>"]/g, (one) => SPECIAL[one] ?? one);

/** Puts a preview into a page. Chat apps don’t run scripts, so it has to be there from the start. */
export function withPreview(html: string, preview: Preview, origin: string): string {
  const [title, description] = [plain(preview.title), plain(preview.description)];
  const image = plain(`${origin}/share/${preview.image}.jpg`);
  const tags = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<meta property="og:site_name" content="${PRODUCT_NAME}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ];
  return html
    .replace(/<title>[^<]*<\/title>/, "")
    .replace(/<meta\s+name="description"[^>]*>/, "")
    .replace("</head>", () => `${tags.join("\n")}\n</head>`);
}
