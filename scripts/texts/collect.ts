import { globSync, readFileSync } from "node:fs";
import ts from "typescript";

/** Everything here is written for people to read. The rest of the code talks to machines. */
const WRITTEN_FOR_PEOPLE = [
  "apps/web/src/**/*.{ts,tsx}",
  "packages/shared/src/{circle,narration,outside,practice,product,words}.ts",
  "apps/server/src/api.ts",
  "apps/server/src/circles/*.ts",
  "apps/server/src/limits/gate.ts",
  "apps/server/src/links/*.ts",
  "apps/server/src/mail/follow-ups.ts",
  "apps/server/src/notices/notices.ts",
  "apps/server/src/runs/*.ts",
  "apps/server/src/signals/*.ts",
  "apps/server/src/seen-before/*.ts",
  "apps/server/src/verdict/{analyse,rules}.ts",
  "apps/server/src/agent/{habits,rules,visit}.ts",
];
const NOT_THESE =
  /\.test\.ts$|testing\.ts$|\/owner\/|practice-visit|\/show\/(?!phones)|official-sites|links\/named|fingerprint\.ts/;

/** Attributes that people read or hear. All others are for the browser. */
const READ_OUT =
  /^(aria-(label|description|roledescription|valuetext)|alt|title|placeholder|label|sure|button|text)$/;

const LETTERS = /\p{L}{2}/u;
/** Lists of words, queries, fonts and headers are for machines, even with spaces in them. */
const FOR_MACHINES =
  /\n|sans-serif|max-age|^(SELECT|INSERT|DELETE|UPDATE) |^: still here$|^#|^(click|fill|choose|scroll) \{?/;
/** A name for a machine looks like `could_not_tell`, `click` or `--ink`. A text doesn’t. */
const isText = (text: string): boolean =>
  LETTERS.test(text) &&
  !FOR_MACHINES.test(text) &&
  (/^\d+ \p{L}{3}/u.test(text) ||
    /^[“"]?\p{Lu}[\p{L}’]*[\p{Ll}\d.!?:…]/u.test(text) ||
    /\p{L}[,.]? \p{L}/u.test(text));

/** `inWords` makes lists such as “your name, your email and your password”. */
const LISTS = ["{0} and {1}", "{0}, {1}"];
/** What follows a whole sentence is translated for itself. */
const FOLLOWS = /(?<=[.!?…])\s*(\{\d+\}\s*)+$/;

/** What goes into a hole of a text gets a number, so that a translation can move it. */
class Text {
  #holes = 0;
  words = "";
  add(words: string): this {
    this.words += words;
    return this;
  }
  hole(): this {
    return this.add(`{${this.#holes++}}`);
  }
}

/** Line breaks in the code of a page don’t count, the way React sees it. */
const asShown = (raw: string): string => {
  const lines = raw.split("\n");
  return lines
    .map((line, n) => {
      const start = n === 0 ? line : line.trimStart();
      return n === lines.length - 1 ? start : start.trimEnd();
    })
    .filter(Boolean)
    .join(" ");
};

/** Whether the code around a text only uses it to compare, to search, to log or to fail. */
function forMachines(node: ts.Expression): boolean {
  const { parent } = node;
  if (ts.isPropertyAssignment(parent))
    return parent.name === node || parent.name.getText() === "rel";
  if (ts.isBinaryExpression(parent)) return /^(===|!==|in)$/.test(parent.operatorToken.getText());
  if (ts.isNewExpression(parent))
    return /^(Error|TypeError|NotFoundError|Event|URL|RegExp)$/.test(parent.expression.getText());
  // Lists of words to compare with.
  if (ts.isCallExpression(parent) && parent.expression.getText() === "list") return true;
  if (ts.isCallExpression(parent) && ts.isPropertyAccessExpression(parent.expression))
    return /^(log|test|includes|startsWith|endsWith|prepare|warn|info|error|debug)$/.test(
      parent.expression.name.text,
    );
  // Such as "co me io".split(" "), or the name of an error.
  return ts.isPropertyAccessExpression(parent) || ts.isPropertyDeclaration(parent);
}

function inFile(path: string, found: (text: string) => void): void {
  const file = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true);
  const isLiteral = (node: ts.Node): node is ts.StringLiteralLike => ts.isStringLiteralLike(node);

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node) || ts.isExportDeclaration(node)) return;
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) {
      const text = new Text();
      let written = false;
      for (const child of node.children) {
        if (ts.isJsxText(child)) {
          const shown = asShown(child.text);
          written ||= LETTERS.test(shown);
          text.add(shown);
        } else if (ts.isJsxExpression(child) && child.expression && isLiteral(child.expression))
          text.add(child.expression.text);
        else if (!ts.isJsxExpression(child) || child.expression) text.hole();
      }
      if (written) found(text.words.trim());
      ts.forEachChild(node, visit);
      return;
    }
    if (ts.isJsxAttribute(node)) {
      if (READ_OUT.test(node.name.getText()) && node.initializer) {
        if (isLiteral(node.initializer)) found(node.initializer.text);
        else visit(node.initializer);
      } else if (
        node.initializer &&
        !isLiteral(node.initializer) &&
        !/^(className|style|key|to|href|rel)$/.test(node.name.getText())
      )
        visit(node.initializer);
      return;
    }
    if (ts.isTemplateExpression(node)) {
      if (forMachines(node)) return;
      const text = new Text().add(node.head.text);
      for (const { literal } of node.templateSpans) text.hole().add(literal.text);
      // With a word in every hole, it either reads like a text or it doesn’t.
      const filled = text.words.replace(/\{\d+\}/g, "Xx");
      const ownWord = /(^|[\s“(’])\p{L}{2,}/u.test(text.words);
      if (ownWord && isText(filled) && !/[<>=\\/#]|\bcase_/.test(text.words))
        found(text.words.trim());
      ts.forEachChild(node, visit);
      return;
    }
    if (isLiteral(node)) {
      if (!forMachines(node) && isText(node.text)) found(node.text.trim());
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
}

/** Every text that a person can get to read, in the order of the code. */
export function collectTexts(): string[] {
  const texts = new Set(LISTS);
  for (const path of globSync(WRITTEN_FOR_PEOPLE)
    .map((file) => file.replaceAll("\\", "/"))
    .toSorted())
    if (!NOT_THESE.test(path))
      inFile(path, (text) => {
        if (LETTERS.test(text)) texts.add(text.replace(FOLLOWS, ""));
      });
  return [...texts];
}
