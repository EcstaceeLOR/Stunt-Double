import { expect, test } from "vitest";
import { translator } from "./translate.ts";

const say = translator("es", {
  "It wants {0}.": "Quiere {0}.",
  "It asks for {0}.": "Pide {0}.",
  "{0} makes something up.": "{0} se inventa algo.",
  "{0} types one that never existed.": "{0} escribe una que nunca existió.",
  "This is a scam": "Esto es una estafa",
  "It was after {0}.": "Buscaba {0}.",
  "your name": "tu nombre",
  "your password": "tu contraseña",
  "your card details": "los datos de tu tarjeta",
  "{0} and {1}": "{0} y {1}",
  "{0}, {1}": "{0}, {1}",
  "Copied. Send it only to people you trust.": "Copiado. Envíalo solo a quien confíes.",
  "{0}, shown to {1} by {2}": "{0}, {2} lo enseñó a {1}",
  "{0} visits are ahead of yours.": { one: "Hay {0} visita.", other: "Hay {0} visitas." },
  "Not yet": null,
  "Is it (really) 100% $9.99?": "¿De verdad?",
});

test("a line of a film is put together from many texts, and each finds its words", () => {
  expect(say("It asks for your password. Juni types one that never existed.")).toBe(
    "Pide tu contraseña. Juni escribe una que nunca existió.",
  );
  expect(say("It was after your name, your password and your card details.")).toBe(
    "Buscaba tu nombre, tu contraseña y los datos de tu tarjeta.",
  );
});

test("several sentences can be one text, also among others", () => {
  expect(say("This is a scam")).toBe("Esto es una estafa");
  expect(say("It was after your name. This is a scam.")).toBe(
    "Buscaba tu nombre. Esto es una estafa.",
  );
  expect(say("Copied. Send it only to people you trust. It wants your name.")).toBe(
    "Copiado. Envíalo solo a quien confíes. Quiere tu nombre.",
  );
});

test("a translation can put things in another order, and count its own way", () => {
  expect(say("A visit, shown to Family by Ada")).toBe("A visit, Ada lo enseñó a Family");
  expect(say("1 visits are ahead of yours.")).toBe("Hay 1 visita.");
  expect(say("5 visits are ahead of yours.")).toBe("Hay 5 visitas.");
});

test("words of a page are quoted as they were, and numbers keep their order in any direction", () => {
  const texts = {
    "Call {0}": "اتصل بـ {0}",
    "{0} taps “{1}”.": "{0} يضغط على “{1}”.",
    Next: "التالي",
  };
  const arabic = translator("ar", texts, "rtl");
  expect(arabic("Next")).toBe("التالي");
  expect(arabic("Call 0300 123 2040")).toBe("اتصل بـ \u20680300 123 2040\u2069");
  expect(arabic("Juni taps “Next”.")).toBe("\u2068Juni\u2069 يضغط على “\u2068Next\u2069”.");
});

test("what isn’t ours stays as it is, instead of half translated", () => {
  for (const text of ["It wanted your card and your trust", "Not yet", "Pay now", "  ", "£1.99"])
    expect(say(text)).toBe(text);
  expect(say("It wants the keys to the shed.")).toBe("Quiere the keys to the shed.");
  expect(say("It asks for your name. And a pony!")).toBe("Pide tu nombre. And a pony!");
});

test("signs in a text mean nothing special, and spaces around it stay", () => {
  expect(say(" Is it (really) 100% $9.99? ")).toBe(" ¿De verdad? ");
  expect(say("It wants $& and $1.")).toBe("Quiere $& y $1.");
});

test("nothing can be written that keeps it busy", () => {
  const start = performance.now();
  say(`It wants ${"your name, ".repeat(3000)}and`);
  say("A. ".repeat(3000));
  expect(performance.now() - start).toBeLessThan(2000);
});
