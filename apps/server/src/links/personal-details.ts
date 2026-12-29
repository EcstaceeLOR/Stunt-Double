type Kind = "email" | "phone" | "name";

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const STAND_IN: Record<Kind, string> = {
  email: "visitor@example.com",
  phone: "07700900123",
  name: "Visitor",
};

/**
 * Finds what a link says about the person it was sent to, and offers the same link without it.
 * Scam links often carry the target's email address so the page can greet them by name.
 */
export function personalDetailsIn(url: URL): { kinds: Kind[]; cleaned: string | null } {
  const kinds = new Set<Kind>();
  const cleaned = new URL(url);

  const swapEmails = (text: string): string => {
    const plain = decode(text);
    if (EMAIL.test(plain)) {
      kinds.add("email");
      return plain.replace(new RegExp(EMAIL, "g"), STAND_IN.email);
    }
    // Some kits hide the address in base64.
    if (/^[\w+/-]{12,}={0,2}$/.test(plain)) {
      const inner = Buffer.from(plain, "base64").toString("utf8");
      if (new RegExp(`^${EMAIL.source}$`).test(inner)) {
        kinds.add("email");
        return Buffer.from(STAND_IN.email).toString("base64");
      }
    }
    return text;
  };

  const swapNamed = (params: URLSearchParams): boolean => {
    let changed = false;
    for (const [name, value] of [...params]) {
      let next = swapEmails(value);
      if (/^(phone|mobile|tel|telephone|msisdn|cell|number)$/i.test(name)) {
        if (/^\+?[\d\s()-]{7,20}$/.test(value)) {
          kinds.add("phone");
          next = STAND_IN.phone;
        }
      } else if (/^((first|last|full|sur|user|customer)[-_]?name|name|fname|lname)$/i.test(name)) {
        if (/^[\p{L}' .-]{2,60}$/u.test(value)) {
          kinds.add("name");
          next = STAND_IN.name;
        }
      }
      if (next !== value) {
        params.set(name, next);
        changed = true;
      }
    }
    return changed;
  };

  swapNamed(cleaned.searchParams);
  cleaned.pathname = cleaned.pathname
    .split("/")
    .map((segment) => {
      const next = swapEmails(segment);
      return next === segment ? segment : encodeURIComponent(next);
    })
    .join("/");
  const fragment = cleaned.hash.slice(1);
  if (/^[\w-]+=[^=]/.test(fragment)) {
    const params = new URLSearchParams(fragment);
    if (swapNamed(params)) cleaned.hash = params.toString();
  } else if (fragment) {
    cleaned.hash = swapEmails(fragment);
  }
  return { kinds: [...kinds], cleaned: kinds.size > 0 ? cleaned.href : null };
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
