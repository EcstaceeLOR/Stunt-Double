/**
 * Practice sites live inside every Double, so nobody else can open them. Their addresses are under
 * example.com, which is set aside for uses like this and can never belong to a scammer.
 */
const PLACE = "example.com";

/** What people can try from the first page, with the message each trap would arrive in. */
export const PRACTICE_MESSAGES: { name: string; site: string; message: string }[] = [
  {
    name: "A parcel fee",
    site: "parcel-fee",
    message:
      "Swiftwing: we couldn’t deliver your parcel. Pay the £1.99 redelivery fee today or it goes back:",
  },
  {
    name: "A bank warning",
    site: "bank-login",
    message:
      "Your bank account has been limited after a sign-in from a new phone. Confirm it’s you within 2 hours:",
  },
  {
    name: "A prize",
    site: "prize-draw",
    message: "Congratulations! Your number won today’s draw. Claim your new phone before midnight:",
  },
  {
    name: "A crypto wallet",
    site: "crypto-wallet",
    message:
      "Your wallet is out of date and will be locked tonight. Update it now to keep your coins:",
  },
  {
    name: "An honest shop",
    site: "small-shop",
    message: "Hi, the mittens you asked about are back in stock. Have a look:",
  },
];

export const practiceAddress = (site: string): string => `https://${site}.${PLACE}/`;

/** Which practice site an address belongs to, or null for a real one. */
export function practiceSite(address: string): string | null {
  const { hostname } = URL.parse(address) ?? {};
  return hostname?.endsWith(`.${PLACE}`) ? hostname.slice(0, -PLACE.length - 1) : null;
}
