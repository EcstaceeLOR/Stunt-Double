import type { Takedown } from "@stunt-double/shared";

/** Somewhere a report does some good, and how it gets there. */
export interface Place {
  name: string;
  /** What they can do about it. */
  does: string;
  way: { mail: string } | { form: string };
}

const CAN: Record<Takedown["contacts"][number]["role"], string> = {
  host: "They keep the page online, so they can switch it off.",
  registrar: "They sold the address, so they can take it back.",
};

/** Companies that throw emails away and want a form instead. */
const FORMS: Record<string, string> = {
  "abuse@cloudflare.com": "https://abuse.cloudflare.com/phishing",
};

export function placesFor({ page, contacts, brand }: Takedown): Place[] {
  return [
    ...contacts.map(({ role, name, email }) => {
      const form = FORMS[email.toLowerCase()];
      return { name, does: CAN[role], way: form ? { form } : { mail: email } };
    }),
    ...(brand
      ? [
          {
            name: brand.name,
            does: "The page pretends to be them. Look on their own site for how to report a fake.",
            way: { form: `https://${brand.site}/` },
          },
        ]
      : []),
    {
      name: "Google’s list of dangerous sites",
      does: "Chrome, Safari and Firefox show a red warning for every page on it.",
      way: {
        form: `https://safebrowsing.google.com/safebrowsing/report_phish/?url=${encodeURIComponent(page)}`,
      },
    },
    {
      name: "Microsoft’s list of dangerous sites",
      does: "Edge warns people about every page on it.",
      way: { form: "https://www.microsoft.com/en-us/wdsi/support/report-unsafe-site-guest" },
    },
    {
      name: "The Anti-Phishing Working Group",
      does: "They pass reports on to banks, browsers and the police.",
      way: { mail: "reportphishing@apwg.org" },
    },
  ];
}

export const mailTo = (email: string, subject: string, text: string): string =>
  `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text.replaceAll("\n", "\r\n"))}`;
