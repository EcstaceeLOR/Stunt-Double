import type { Persona } from "@stunt-double/shared";

export type Country = Persona["country"];

export interface Contact {
  name: string;
  /** What it is for, in a few words. */
  what: string;
  /** Shown on the button. */
  label: string;
  href: string;
  /** The official page these details were read from. */
  source: string;
}

export interface Help {
  country: string;
  /** A quick way to reach a bank or block a card, where the whole country shares one. */
  bank?: Contact;
  report: Contact[];
}

/** The day every contact below was last compared with its source. */
export const CHECKED = new Date("2026-12-30T12:00:00Z");

const page = (name: string, what: string, label: string, href: string, source = href) => ({
  name,
  what,
  label,
  href,
  source,
});
const call = (name: string, what: string, number: string, source: string) => ({
  name,
  what,
  label: `Call ${number}`,
  href: `tel:${number.replace(/[^\d+]/g, "")}`,
  source,
});

export const HELP: Record<Country, Help> = {
  GB: {
    country: "United Kingdom",
    bank: call(
      "159",
      "Puts you through to your bank",
      "159",
      "https://www.reportfraud.police.uk/reporting-a-fraud/",
    ),
    report: [
      page(
        "Report Fraud",
        "The police’s fraud centre. In Scotland, call 101 instead",
        "Report online",
        "https://www.reportfraud.police.uk/",
        "https://www.reportfraud.police.uk/contact-us/",
      ),
      call(
        "Report Fraud",
        "The same, by phone",
        "0300 123 2040",
        "https://www.reportfraud.police.uk/contact-us/",
      ),
      page(
        "7726",
        "Forward a scam text to this number for free. Forward emails to report@phishing.gov.uk",
        "How to forward it",
        "https://www.gov.uk/report-suspicious-emails-websites-phishing",
      ),
    ],
  },
  US: {
    country: "United States",
    report: [
      page(
        "Federal Trade Commission",
        "Report what happened",
        "Report online",
        "https://reportfraud.ftc.gov/",
        "https://consumer.ftc.gov/articles/how-recognize-avoid-phishing-scams",
      ),
      page(
        "IdentityTheft.gov",
        "A plan for you if they have your Social Security, card or bank number",
        "Get a plan",
        "https://www.identitytheft.gov/",
        "https://consumer.ftc.gov/articles/how-recognize-avoid-phishing-scams",
      ),
    ],
  },
  CA: {
    country: "Canada",
    report: [
      page(
        "Canadian Anti-Fraud Centre",
        "Report what happened. Tell your local police too",
        "Report online",
        "https://reportcyberandfraud.canada.ca/",
        "https://antifraudcentre-centreantifraude.ca/report-signalez-eng.htm",
      ),
      call(
        "Canadian Anti-Fraud Centre",
        "The same, by phone, Monday to Friday",
        "1-888-495-8501",
        "https://antifraudcentre-centreantifraude.ca/scams-fraudes/victim-victime-eng.htm",
      ),
    ],
  },
  AU: {
    country: "Australia",
    report: [
      call(
        "IDCARE",
        "Free help if they have your details or your ID",
        "1800 595 160",
        "https://www.scamwatch.gov.au/report-a-scam",
      ),
      page(
        "ReportCyber",
        "Tell the police if you lost money",
        "Report online",
        "https://www.cyber.gov.au/report-and-recover/recover-from/scams",
      ),
      page(
        "Scamwatch",
        "Report the scam so others are warned",
        "Report online",
        "https://www.scamwatch.gov.au/report-a-scam",
      ),
    ],
  },
  IE: {
    country: "Ireland",
    report: [
      page(
        "An Garda Síochána",
        "Report it at your local Garda station. Bring the message with you",
        "Find out how",
        "https://www.garda.ie/en/crime/fraud/",
        "https://www.fraudsmart.ie/2026/01/22/fraudsmart-alert-protect-your-money-from-bank-impersonators/",
      ),
    ],
  },
  FR: {
    country: "France",
    report: [
      page(
        "17Cyber",
        "Police and gendarmes, day and night, by chat",
        "Get help online",
        "https://17cyber.gouv.fr/",
      ),
      call(
        "Info Escroqueries",
        "Free advice about scams, Monday to Friday",
        "0 805 805 817",
        "https://www.economie.gouv.fr/dgccrf/les-fiches-pratiques/phishing-hameconnage-soyez-vigilant-sur-les-informations-que-vous",
      ),
    ],
  },
  DE: {
    country: "Germany",
    bank: call(
      "Sperr-Notruf",
      "Blocks cards, day and night",
      "116 116",
      "https://www.sperr-notruf.de/",
    ),
    report: [
      page(
        "Onlinewache",
        "The police of your state",
        "Report online",
        "https://portal.onlinewache.polizei.de/",
      ),
    ],
  },
  ES: {
    country: "Spain",
    report: [
      call(
        "INCIBE",
        "Free, private advice every day from 8:00 to 23:00",
        "017",
        "https://www.incibe.es/ciudadania/atencion-telefonica",
      ),
      page(
        "INCIBE",
        "The same by chat, and how to go to the police",
        "Get help online",
        "https://www.incibe.es/linea-de-ayuda-en-ciberseguridad",
      ),
    ],
  },
  IT: {
    country: "Italy",
    report: [
      page(
        "Polizia Postale",
        "The police for crimes online",
        "Report online",
        "https://www.commissariatodips.it/",
        "https://www.poliziadistato.it/articolo/per-le-segnalazioni---commissariato-di-p.s.-online",
      ),
    ],
  },
  NL: {
    country: "Netherlands",
    report: [
      page(
        "Fraudehelpdesk",
        "Advice, and where to report it",
        "Report online",
        "https://www.fraudehelpdesk.nl/fraude-melden/",
      ),
      call(
        "Fraudehelpdesk",
        "The same, by phone",
        "088 786 73 72",
        "https://www.fraudehelpdesk.nl/",
      ),
    ],
  },
  NG: {
    country: "Nigeria",
    report: [
      call(
        "Police National Cybercrime Centre",
        "Report what happened",
        "+234 916 834 3711",
        "https://nccc.npf.gov.ng/contact",
      ),
      page(
        "Police National Cybercrime Centre",
        "The same, online",
        "Report online",
        "https://nccc.npf.gov.ng/contact",
      ),
    ],
  },
  IN: {
    country: "India",
    bank: call(
      "Cyber fraud helpline",
      "Can freeze a payment if you call quickly",
      "1930",
      "https://www.pib.gov.in/PressReleasePage.aspx?PRID=1988272",
    ),
    report: [
      page(
        "National Cyber Crime Reporting Portal",
        "Report what happened",
        "Report online",
        "https://cybercrime.gov.in/",
        "https://i4c.mha.gov.in/ncrp.aspx",
      ),
    ],
  },
};
