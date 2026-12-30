import type { RequestedItem } from "@stunt-double/shared";

/** What someone may already have given away, in the order it has to be dealt with. */
export const GIVEN = [
  "device",
  "wallet",
  "money",
  "code",
  "card",
  "bank",
  "password",
  "id",
  "contact",
] as const;
export type Given = (typeof GIVEN)[number];

interface Advice {
  /** On the button. */
  name: string;
  title: string;
  text: string;
  /** Worth showing the quick way to a bank next to it. */
  bank?: true;
}

export const ADVICE: Record<Given, Advice> = {
  device: {
    name: "Control of my device",
    title: "Take the device off the internet now.",
    text: "Turn off Wi-Fi and mobile data, then remove whatever they had you install. Don’t open your bank on it until someone you trust has looked at it.",
  },
  wallet: {
    name: "My wallet’s recovery words",
    title: "Move what’s left to a new wallet.",
    text: "Make one with new recovery words, on another device. The old words can’t be made safe again.",
  },
  money: {
    name: "Money",
    title: "Ask your bank to stop the payment.",
    text: "Ring them now and say it was a scam. The sooner they hear, the better the chance of getting it back.",
    bank: true,
  },
  code: {
    name: "A code from my bank or phone",
    title: "Tell your bank you gave away a code.",
    text: "Ring them now. They can stop payments you didn’t make and lock the account. If the code was for something else, sign in there and sign everyone else out.",
    bank: true,
  },
  card: {
    name: "My card details",
    title: "Freeze the card.",
    text: "Do it in your bank’s app, or ring the number on the back of the card. Ask for a new one, and look for payments you don’t know.",
    bank: true,
  },
  bank: {
    name: "My bank details",
    title: "Tell your bank who has them.",
    text: "Use the number on your card or in the app, never one from the message. Ask them to watch for payments you didn’t make.",
    bank: true,
  },
  password: {
    name: "A password",
    title: "Change that password.",
    text: "If it opens your email, start there. Change it everywhere else you used it, and turn on two-step sign-in.",
  },
  id: {
    name: "My ID or date of birth",
    title: "Tell whoever gave you the ID.",
    text: "Ask how to replace it. For the next few months, look out for loans or accounts you never opened.",
  },
  contact: {
    name: "My name, number or address",
    title: "Expect them to try again.",
    text: "They may ring and know your name. Hang up, and ring the real company on a number you find yourself.",
  },
};

const MEANS: Partial<Record<RequestedItem, Given>> = {
  remote_access: "device",
  crypto_phrase: "wallet",
  money_transfer: "money",
  one_time_code: "code",
  card_number: "card",
  card_expiry: "card",
  card_security_code: "card",
  bank_account: "bank",
  password: "password",
  username: "password",
  national_id: "id",
  id_photo: "id",
  date_of_birth: "id",
  full_name: "contact",
  email: "contact",
  phone: "contact",
  address: "contact",
};

/** What this page was after, most urgent first. */
export function wantedBy(items: Iterable<RequestedItem>): Given[] {
  const wanted = new Set([...items].map((item) => MEANS[item]));
  return GIVEN.filter((given) => wanted.has(given));
}

const TIPS: Partial<Record<Given, string>> = {
  device: "A real warning on your screen never gives you a phone number to ring.",
  wallet: "No real wallet, shop or helper ever needs your recovery words. Not once.",
  code: "A code from your bank is only for something you started yourself. A page that a message sent you to has no reason to want it.",
  card: "A small fee is the oldest way to get a card number. Open the company’s own app and see if you owe anything there.",
  bank: "Your bank already has your bank details. It doesn’t need you to type them in from a link.",
  password: "Don’t sign in from a link in a message. Open the site the way you always do.",
  id: "Nobody real asks for ID through a link you weren’t expecting.",
};

export const tipFor = (wanted: Given[]): string =>
  wanted.map((given) => TIPS[given]).find((tip) => tip !== undefined) ??
  "Don’t use the link in a message. Go to the company’s own app or site yourself.";
