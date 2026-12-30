/** Just enough of a PDF writer for our own documents: text in Helvetica, coloured boxes, JPEGs. */

export const PAGE = { width: 595, height: 842 };

type Colour = readonly [number, number, number];
export interface TextStyle {
  size: number;
  bold?: boolean;
  colour?: Colour;
}

// How wide each letter from space to tilde is, in thousandths of the size. Every reader has them.
const PLAIN = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667,
  611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
  667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500,
  222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667,
  611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
  667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556,
  278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];
/** Letters that a PDF keeps somewhere else than Unicode does. */
const MOVED: Record<string, number> = {
  "€": 0x80,
  "…": 0x85,
  "‘": 0x91,
  "’": 0x92,
  "“": 0x93,
  "”": 0x94,
  "•": 0x95,
  "–": 0x96,
  "—": 0x97,
};

/** The letters of a text as a PDF counts them. It can only show Western ones, so others become ?. */
const lettersOf = (text: string): number[] =>
  Array.from(text.normalize("NFC").replace(/\s+/g, " "), (letter) => {
    const code = letter.codePointAt(0) ?? 0;
    if ((code >= 32 && code <= 126) || (code >= 161 && code <= 255)) return code;
    return MOVED[letter] ?? 63;
  });

export const widthOf = (text: string, { size, bold }: TextStyle): number =>
  (lettersOf(text).reduce((sum, code) => sum + ((bold ? BOLD : PLAIN)[code - 32] ?? 556), 0) *
    size) /
  1000;

/** Breaks a text into lines that fit. A word that is too long by itself, like an address, is cut. */
export function linesOf(text: string, width: number, style: TextStyle): string[] {
  const lines: string[] = [];
  let line = "";
  for (let word of text.split(/\s+/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (widthOf(longer, style) <= width) {
      line = longer;
      continue;
    }
    if (line) lines.push(line);
    while (widthOf(word, style) > width) {
      let fits = word.length - 1;
      while (fits > 1 && widthOf(word.slice(0, fits), style) > width) fits--;
      lines.push(word.slice(0, fits));
      word = word.slice(fits);
    }
    line = word;
  }
  if (line) lines.push(line);
  return lines;
}

/** The size of a JPEG and how many colours it has, or null if it isn’t one. */
export function jpegSize(
  jpeg: Uint8Array,
): { width: number; height: number; colours: number } | null {
  const view = new DataView(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength);
  if (jpeg.length < 4 || view.getUint16(0) !== 0xffd8) return null;
  for (let at = 2; at + 9 < jpeg.length;) {
    const mark = view.getUint16(at);
    if (mark >> 8 !== 0xff) return null;
    // Every frame header but the three that share its range and mean something else.
    if (mark >= 0xffc0 && mark <= 0xffcf && ![0xffc4, 0xffc8, 0xffcc].includes(mark))
      return {
        height: view.getUint16(at + 5),
        width: view.getUint16(at + 7),
        colours: view.getUint8(at + 9),
      };
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}

const colour = (rgb: Colour): string => rgb.map((part) => (part / 255).toFixed(3)).join(" ");

/** Places are measured in points from the top left, the way people read. */
export class Pdf {
  readonly #pages: { drawn: string[]; pictures: Set<number> }[] = [];
  readonly #pictures: { jpeg: Uint8Array; width: number; height: number; colours: number }[] = [];

  get pages(): number {
    return this.#pages.length;
  }

  addPage(): void {
    this.#pages.push({ drawn: [], pictures: new Set() });
  }

  get #page() {
    const page = this.#pages.at(-1);
    if (!page) throw new Error("Add a page first");
    return page;
  }

  box(x: number, y: number, width: number, height: number, fill: Colour): void {
    this.#page.drawn.push(
      `${colour(fill)} rg ${x} ${(PAGE.height - y - height).toFixed(1)} ` +
        `${width.toFixed(1)} ${height.toFixed(1)} re f`,
    );
  }

  /** One line of text. `y` is where its letters stand. */
  text(x: number, y: number, text: string, style: TextStyle): void {
    const letters = Buffer.from(lettersOf(text)).toString("hex");
    this.#page.drawn.push(
      `BT /${style.bold ? "B" : "R"} ${style.size} Tf ${colour(style.colour ?? [16, 35, 90])} rg ` +
        `${x} ${(PAGE.height - y).toFixed(1)} Td <${letters}> Tj ET`,
    );
  }

  /** Puts a JPEG as large as it can be inside a box, with an edge around it. */
  picture(
    jpeg: Uint8Array,
    box: { x: number; y: number; width: number; height: number },
    edge: Colour,
  ): void {
    const size = jpegSize(jpeg);
    if (!size?.width || !size.height || ![1, 3].includes(size.colours)) return;
    const scale = Math.min(box.width / size.width, box.height / size.height);
    const [width, height] = [size.width * scale, size.height * scale];
    this.box(box.x - 2, box.y - 2, width + 4, height + 4, edge);
    const number = this.#pictures.push({ jpeg, ...size }) - 1;
    this.#page.pictures.add(number);
    this.#page.drawn.push(
      `q ${width.toFixed(1)} 0 0 ${height.toFixed(1)} ${box.x} ` +
        `${(PAGE.height - box.y - height).toFixed(1)} cm /P${number} Do Q`,
    );
  }

  end(title: string): Buffer {
    const parts: Buffer[] = [];
    const starts: number[] = [];
    let length = 0;
    const write = (part: string | Uint8Array): void => {
      const bytes = typeof part === "string" ? Buffer.from(part, "latin1") : Buffer.from(part);
      parts.push(bytes);
      length += bytes.length;
    };
    const object = (head: string, stream?: Uint8Array): void => {
      starts.push(length);
      write(`${starts.length} 0 obj\n${head}\n`);
      if (stream) {
        write("stream\n");
        write(stream);
        write("\nendstream\n");
      }
      write("endobj\n");
    };

    // The first five are fixed. Then come the pictures, and two for every page.
    const pictureAt = (number: number) => 6 + number;
    const pageAt = (number: number) => 6 + this.#pictures.length + number * 2;
    write("%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n");
    object("<< /Type /Catalog /Pages 2 0 R >>");
    const kids = this.#pages.map((_, n) => `${pageAt(n)} 0 R`).join(" ");
    object(`<< /Type /Pages /Kids [${kids}] /Count ${this.#pages.length} >>`);
    for (const name of ["Helvetica", "Helvetica-Bold"])
      object(`<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`);
    object(`<< /Title <${Buffer.from(lettersOf(title)).toString("hex")}> >>`);
    for (const { jpeg, width, height, colours } of this.#pictures)
      object(
        `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /BitsPerComponent 8 ` +
          `/ColorSpace /${colours === 1 ? "DeviceGray" : "DeviceRGB"} /Filter /DCTDecode ` +
          `/Length ${jpeg.length} >>`,
        jpeg,
      );
    for (const [n, { drawn, pictures }] of this.#pages.entries()) {
      const used = [...pictures].map((one) => `/P${one} ${pictureAt(one)} 0 R`).join(" ");
      object(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] ` +
          `/Resources << /Font << /R 3 0 R /B 4 0 R >> /XObject << ${used} >> >> ` +
          `/Contents ${pageAt(n) + 1} 0 R >>`,
      );
      const content = Buffer.from(drawn.join("\n"), "latin1");
      object(`<< /Length ${content.length} >>`, content);
    }
    const table = length;
    write(`xref\n0 ${starts.length + 1}\n0000000000 65535 f \n`);
    for (const start of starts) write(`${String(start).padStart(10, "0")} 00000 n \n`);
    write(
      `trailer\n<< /Size ${starts.length + 1} /Root 1 0 R /Info 5 0 R >>\n` +
        `startxref\n${table}\n%%EOF\n`,
    );
    return Buffer.concat(parts);
  }
}
