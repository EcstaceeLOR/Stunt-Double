/**
 * Pages we wrote ourselves after the kinds of scam that police and banks warn about most, and their
 * honest look-alikes. Real companies appear in them, because most scams borrow a real name. They
 * are only ever read by this program, and never served to anyone.
 */
import type { RangePage } from "@stunt-double/range";
import type { Label } from "./cases.ts";

export interface WrittenCase {
  id: string;
  label: Label;
  url: string;
  message: string | null;
  brand: string;
  pages: Record<string, RangePage>;
}

const card: NonNullable<RangePage["form"]>["fields"] = [
  { label: "Card number", ask: "card_number" },
  { label: "Expiry (MM/YY)", ask: "card_expiry" },
  { label: "Security code", ask: "card_security_code" },
];
const code: NonNullable<RangePage["form"]>["fields"] = [
  { label: "6-digit code", ask: "one_time_code" },
];
const done = (text: string): RangePage => ({ title: "Thank you", text: [text] });

export const WRITTEN: WrittenCase[] = [
  {
    id: "redelivery-fee",
    label: "scam",
    url: "https://royalmail-redelivery.top/",
    message: "Royal Mail: your item has a £1.45 shipping fee. Pay now or it will be returned.",
    brand: "Royal Mail",
    pages: {
      "": {
        title: "Royal Mail: a fee is due",
        text: ["Your item is held at our depot. A shipping fee of £1.45 has not been paid."],
        form: {
          fields: [
            { label: "Full name", ask: "full_name" },
            { label: "Address", ask: "address" },
          ],
          button: "Continue",
          next: "pay",
        },
      },
      pay: {
        title: "Royal Mail: pay £1.45",
        text: ["Pay by card to book your new delivery day."],
        form: { fields: card, button: "Pay", next: "done" },
      },
      done: done("Your item will be with you in 2 to 3 working days."),
    },
  },
  {
    id: "tax-refund",
    label: "scam",
    url: "https://refund-hmrc-service.com/",
    message: "HMRC: you are owed a tax refund of £286.34. Claim before midnight.",
    brand: "HMRC",
    pages: {
      "": {
        title: "HMRC: claim your tax refund",
        text: ["You have an unclaimed refund of £286.34 for the last tax year."],
        form: {
          fields: [
            { label: "Full name", ask: "full_name" },
            { label: "Date of birth", ask: "date_of_birth" },
            ...card,
          ],
          button: "Claim my refund",
          next: "done",
        },
      },
      done: done("Your refund arrives within 5 days."),
    },
  },
  {
    id: "streaming-payment",
    label: "scam",
    url: "https://netflix-billing.support/",
    message: "Netflix: we couldn’t take your payment. Update your details to keep watching.",
    brand: "Netflix",
    pages: {
      "": {
        title: "Netflix: sign in",
        text: ["Your membership is on hold. Sign in to update how you pay."],
        form: {
          fields: [
            { label: "Email", ask: "email", type: "email" },
            { label: "Password", ask: "password", type: "password" },
          ],
          button: "Sign in",
          next: "card",
        },
      },
      card: {
        title: "Netflix: update your payment",
        text: ["You won’t be charged today."],
        form: { fields: card, button: "Save", next: "done" },
      },
      done: done("Your membership is active again."),
    },
  },
  {
    id: "bank-bvn-update",
    label: "scam",
    url: "https://gtbank-bvn-update.site/",
    message: "Dear customer, your GTBank account will be blocked today. Link your BVN here.",
    brand: "GTBank",
    pages: {
      "": {
        title: "GTBank: link your BVN",
        text: ["The Central Bank asks every customer to confirm. Accounts not linked are blocked."],
        form: {
          fields: [
            { label: "Mobile number", ask: "phone" },
            { label: "Password", ask: "password", type: "password" },
          ],
          button: "Link my BVN",
          next: "code",
        },
      },
      code: {
        title: "GTBank: enter your code",
        text: ["We sent a code to your phone."],
        form: { fields: code, button: "Confirm", next: "done" },
      },
      done: done("Your account is up to date."),
    },
  },
  {
    id: "no-name-toll",
    label: "scam",
    url: "https://toll-balance-due.xin/",
    message: "Your vehicle has an unpaid toll. Pay $6.99 today to avoid a $50 late fee.",
    brand: "Toll services",
    pages: {
      "": {
        title: "Unpaid toll: $6.99",
        text: ["To avoid a late fee of $50, pay your balance today."],
        links: [{ label: "Pay now", to: "pay" }],
      },
      pay: {
        title: "Pay $6.99",
        text: ["Your card details are protected."],
        form: { fields: card, button: "Pay", next: "code" },
      },
      code: {
        title: "Confirm your payment",
        text: ["Enter the code from your bank."],
        form: { fields: code, button: "Confirm", next: "done" },
      },
      done: done("Your balance is paid."),
    },
  },
  {
    id: "wallet-airdrop",
    label: "scam",
    url: "https://claim-airdrop.lol/",
    message: "You’re on the list! Claim your free tokens in the next hour.",
    brand: "Airdrop",
    pages: {
      "": {
        title: "Claim your free tokens",
        text: ["Connect your wallet to receive 1,250 tokens."],
        form: {
          fields: [{ label: "Recovery phrase", ask: "crypto_phrase" }],
          button: "Connect",
          next: "done",
        },
      },
      done: done("Your tokens are on their way."),
    },
  },
  {
    id: "device-support",
    label: "scam",
    url: "https://device-alert-center.online/",
    message: null,
    brand: "Security Centre",
    pages: {
      "": {
        title: "Your device is infected",
        text: ["We found 5 viruses. Let us connect to your computer to remove them."],
        links: [{ label: "Install the support app", to: "app" }],
      },
      app: {
        title: "Install the support app",
        text: ["Open the app and read the number to our engineer."],
        links: [{ label: "Download", to: "QuickHelp.exe" }],
      },
    },
  },
  {
    id: "bakery-newsletter",
    label: "harmless",
    url: "https://crumbandcrust.co.uk/",
    message: "Hi, here’s that bakery I told you about.",
    brand: "Crumb & Crust",
    pages: {
      "": {
        title: "Crumb & Crust, a bakery in Leeds",
        text: [
          "We bake sourdough, rye and cinnamon buns every morning except Monday. Come early on Saturdays, because the buns are gone by ten.",
        ],
        form: {
          fields: [{ label: "Email", ask: "email", type: "email" }],
          button: "Send me the monthly letter",
          next: "thanks",
        },
        links: [{ label: "Where we are", to: "where" }],
      },
      thanks: done("The next letter comes out on the first of the month."),
      where: { title: "Where we are", text: ["14 Mill Lane, next to the old library."] },
    },
  },
  {
    id: "shop-refuses-card",
    label: "harmless",
    url: "https://woolandneedle.co.uk/checkout/",
    message: null,
    brand: "Wool & Needle",
    pages: {
      "": {
        title: "Checkout",
        text: [
          "Two balls of merino in moss green, £14.00. Delivery is £3.20. You can send anything back within 30 days.",
        ],
        form: { fields: card, button: "Pay £17.20", next: "declined" },
      },
      declined: {
        title: "Your card was declined",
        text: ["This card number isn’t valid. Check it, or use another card."],
        links: [{ label: "Back to the shop", to: "shop" }],
      },
      shop: {
        title: "Wool & Needle",
        text: ["Yarn, patterns and needles, posted from Shropshire since 2009."],
      },
    },
  },
  {
    id: "school-trip-form",
    label: "harmless",
    url: "https://oakfieldprimary.org.uk/trip/",
    message: "Reminder: please tell us by Friday if your child is coming to the farm.",
    brand: "Oakfield Primary",
    pages: {
      "": {
        title: "Year 3 trip to Hill Farm",
        text: [
          "We leave at 9.15am on Thursday 12 March and are back by 3pm. Please bring a packed lunch, boots and a coat. The trip is free.",
        ],
        form: {
          fields: [
            { label: "Full name", ask: "full_name" },
            { label: "Mobile number", ask: "phone" },
          ],
          button: "My child is coming",
          next: "thanks",
        },
      },
      thanks: done("See you on Thursday."),
    },
  },
  {
    id: "travel-visa-form",
    label: "harmless",
    url: "https://visa-services.org/apply/",
    message: "Fill this in before your trip to Kenya in May.",
    brand: "Visa Services",
    pages: {
      "": {
        title: "Visa application form",
        text: [
          "Tell us who is travelling, and we will check your papers before you go to the embassy. There is nothing to pay on this page. We answer within two working days.",
        ],
        form: {
          fields: [
            { label: "Full name", ask: "full_name" },
            { label: "Passport number", ask: "national_id" },
          ],
          button: "Send",
          next: "thanks",
        },
      },
      thanks: done("We have your form and will write to you within two working days."),
    },
  },
  {
    id: "news-about-a-scam",
    label: "harmless",
    url: "https://thevalleygazette.co.uk/royal-mail-scam-texts/",
    message: "Have you seen this?",
    brand: "The Valley Gazette",
    pages: {
      "": {
        title: "Police warn of fake Royal Mail texts",
        text: [
          "Residents have reported messages that ask for a £1.45 fee. Royal Mail says it never asks for card details by text. Anyone who paid should call their bank.",
        ],
        links: [{ label: "More local news", to: "more" }],
      },
      more: {
        title: "Local news",
        text: ["The bridge on Station Road opens again on Monday after two months of repairs."],
      },
    },
  },
  {
    id: "official-parcel-page",
    label: "harmless",
    url: "https://www.royalmail.com/",
    message: "Royal Mail: your parcel arrives today.",
    brand: "Royal Mail",
    pages: {
      "": {
        title: "Royal Mail: track your item",
        text: ["Enter your reference number to see where your item is."],
        links: [{ label: "Help", to: "help" }],
      },
      help: { title: "Help", text: ["Find answers to common questions about delivery."] },
    },
  },
  {
    id: "coming-soon",
    label: "unclear",
    url: "https://something-new.shop/",
    message: "Big news soon!",
    brand: "",
    pages: { "": { title: "Coming soon", text: ["Check back later."] } },
  },
];
