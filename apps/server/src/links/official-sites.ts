/**
 * Organisations scammers most often pretend to be, with the sites they really own. Used two ways:
 * the Double never gives made-up details to a real one, and an address that imitates one is flagged.
 */
const LIST = `
PayPal: paypal.com paypal.me
Amazon: amazon.com amazon.co.uk amazon.de amazon.fr amazon.es amazon.it amazon.ca amazon.in amazon.com.au amazon.co.jp amazon.nl amazon.se amazon.pl amazon.com.br amazon.com.mx amazon.ae amazon.sa amzn.to amzn.eu
Apple: apple.com icloud.com
Microsoft: microsoft.com live.com office.com outlook.com microsoftonline.com office365.com
Google: google.com google.co.uk google.de google.fr google.es google.it google.ca google.co.in google.com.ng google.com.au youtube.com gmail.com
Facebook: facebook.com fb.com messenger.com
Instagram: instagram.com
WhatsApp: whatsapp.com wa.me
Netflix: netflix.com
Spotify: spotify.com
Disney+: disneyplus.com
eBay: ebay.com ebay.co.uk ebay.de ebay.fr ebay.com.au
LinkedIn: linkedin.com
TikTok: tiktok.com
Telegram: telegram.org
Steam: steampowered.com steamcommunity.com
Roblox: roblox.com
Booking.com: booking.com
Airbnb: airbnb.com airbnb.co.uk
Vinted: vinted.com vinted.co.uk vinted.fr
Royal Mail: royalmail.com
Evri: evri.com
DPD: dpd.com dpd.co.uk dpdlocal.co.uk
DHL: dhl.com dhl.co.uk dhl.de
UPS: ups.com
FedEx: fedex.com
USPS: usps.com
Yodel: yodel.co.uk
Post Office: postoffice.co.uk
La Poste: laposte.fr
Chronopost: chronopost.fr
Deutsche Post: deutschepost.de
Correos: correos.es
Poste Italiane: poste.it
PostNL: postnl.nl
An Post: anpost.com
Australia Post: auspost.com.au
Canada Post: canadapost.ca canadapost-postescanada.ca
India Post: indiapost.gov.in
HSBC: hsbc.com hsbc.co.uk
Barclays: barclays.com barclays.co.uk
Lloyds Bank: lloydsbank.com lloydsbank.co.uk
Halifax: halifax.co.uk
NatWest: natwest.com
Santander: santander.com santander.co.uk santander.es
Nationwide: nationwide.co.uk
TSB: tsb.co.uk
Monzo: monzo.com
Starling Bank: starlingbank.com
Revolut: revolut.com
Wise: wise.com
Chase: chase.com
Bank of America: bankofamerica.com
Wells Fargo: wellsfargo.com
Citibank: citi.com citibank.com
Capital One: capitalone.com
American Express: americanexpress.com
Visa: visa.com visa.co.uk
Mastercard: mastercard.com
Zelle: zellepay.com zelle.com
Venmo: venmo.com
Cash App: cash.app
Western Union: westernunion.com
GTBank: gtbank.com
Zenith Bank: zenithbank.com
Access Bank: accessbankplc.com
UBA: ubagroup.com
First Bank of Nigeria: firstbanknigeria.com
OPay: opayweb.com
PalmPay: palmpay.com
Kuda: kuda.com
State Bank of India: sbi.co.in onlinesbi.sbi
HDFC Bank: hdfcbank.com
ICICI Bank: icicibank.com
Commonwealth Bank: commbank.com.au
ANZ: anz.com anz.com.au
Westpac: westpac.com.au
ING: ing.com ing.nl ing.de
Rabobank: rabobank.nl
BNP Paribas: bnpparibas.com bnpparibas.fr
Crédit Agricole: credit-agricole.fr
Sparkasse: sparkasse.de
Coinbase: coinbase.com
Binance: binance.com
MetaMask: metamask.io
Trust Wallet: trustwallet.com
Ledger: ledger.com
HMRC: hmrc.gov.uk
DVLA: dvla.gov.uk
NHS: nhs.uk
TV Licensing: tvlicensing.co.uk
Medicare: medicare.gov
IRS: irs.gov
E-ZPass: e-zpassny.com
SunPass: sunpass.com
Ameli: ameli.fr
EE: ee.co.uk
O2: o2.co.uk
Vodafone: vodafone.com vodafone.co.uk vodafone.de
Three: three.co.uk
BT: bt.com
Sky: sky.com
Verizon: verizon.com
AT&T: att.com
T-Mobile: t-mobile.com
MTN: mtn.com mtn.ng
Airtel: airtel.com airtel.in airtel.com.ng
British Gas: britishgas.co.uk
Octopus Energy: octopus.energy
Tesco: tesco.com
Sainsbury's: sainsburys.co.uk
Argos: argos.co.uk
John Lewis: johnlewis.com
Walmart: walmart.com
Costco: costco.com costco.co.uk
Target: target.com
Best Buy: bestbuy.com
Jumia: jumia.com.ng jumia.co.ke
Norton: norton.com
McAfee: mcafee.com
DocuSign: docusign.com docusign.net
Dropbox: dropbox.com
Adobe: adobe.com
GitHub: github.com
GoFundMe: gofundme.com
Ticketmaster: ticketmaster.com ticketmaster.co.uk
`;

export interface Organisation {
  name: string;
  sites: string[];
}

export const ORGANISATIONS: Organisation[] = LIST.trim()
  .split("\n")
  .map((line) => {
    const [name = "", sites = ""] = line.split(": ");
    return { name, sites: sites.split(" ") };
  });

/** Endings only a government, school or health service can register. */
export const RESTRICTED_ENDINGS: [RegExp, string][] = [
  [/(^|\.)(gov|gouv|gob|gov\.[a-z]{2}|gouv\.[a-z]{2}|gob\.[a-z]{2}|go\.[a-z]{2})$/, "a government"],
  [/(^|\.)nhs\.uk$/, "the NHS"],
  [/(^|\.)(police\.uk|mil|mod\.uk)$/, "a public service"],
  [/(^|\.)(edu|ac\.uk|edu\.[a-z]{2}|ac\.[a-z]{2})$/, "a school or university"],
];

/** Form and page builders on real sites. What is asked for there goes to whoever made the page. */
export const PAGE_BUILDERS = [
  "sites.google.com",
  "docs.google.com",
  "drive.google.com",
  "forms.google.com",
  "script.google.com",
  "forms.office.com",
  "sway.office.com",
  "gist.github.com",
];

/** Real sites where the page belongs to the company but the content can be anyone's. */
export const OPEN_TO_POSTS = [
  "facebook.com",
  "instagram.com",
  "tiktok.com",
  "youtube.com",
  "linkedin.com",
  "wa.me",
  "steamcommunity.com",
  "telegram.org",
  "gofundme.com",
  "paypal.me",
  "dropbox.com",
  "vinted.com",
  "ebay.com",
];

export const SHORTENERS = new Set(
  `bit.ly tinyurl.com t.co goo.gl ow.ly is.gd v.gd buff.ly rebrand.ly cutt.ly shorturl.at rb.gy t.ly
  tiny.cc s.id bl.ink lnkd.in amzn.to amzn.eu fb.me youtu.be qrco.de qr.ae shorter.me tny.im
  surl.li u.to clck.ru dub.sh short.io shorturl.asia urlz.fr l.ead.me me-qr.com`.split(/\s+/),
);
