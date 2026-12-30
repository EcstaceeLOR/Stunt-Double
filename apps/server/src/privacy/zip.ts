import { crc32 } from "node:zlib";

export interface ZipEntry {
  /** Only plain letters, digits, dots, dashes and slashes. */
  name: string;
  content: Uint8Array;
}

/** Writes a zip file piece by piece. Nothing is squeezed, because pictures and videos already are. */
export async function* zip(entries: AsyncIterable<ZipEntry>): AsyncGenerator<Uint8Array> {
  const index: Buffer[] = [];
  let at = 0;
  for await (const { name, content } of entries) {
    const about = Buffer.alloc(26);
    about.writeUInt16LE(20, 0); // the version needed to open it
    about.writeUInt16LE(0x21, 8); // 1 January 1980, because the date has to be something
    about.writeUInt32LE(crc32(content), 10);
    about.writeUInt32LE(content.byteLength, 14);
    about.writeUInt32LE(content.byteLength, 18);
    about.writeUInt16LE(name.length, 22);
    const start = Buffer.concat([Buffer.from("PK\x03\x04"), about, Buffer.from(name, "latin1")]);
    yield start;
    yield content;

    const where = Buffer.alloc(14);
    where.writeUInt32LE(at, 10);
    index.push(
      Buffer.from("PK\x01\x02"),
      Buffer.from([20, 0]),
      about,
      where,
      Buffer.from(name, "latin1"),
    );
    at += start.byteLength + content.byteLength;
  }
  const list = Buffer.concat(index);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(index.length / 5, 4);
  end.writeUInt16LE(index.length / 5, 6);
  end.writeUInt32LE(list.byteLength, 8);
  end.writeUInt32LE(at, 12);
  yield Buffer.concat([list, Buffer.from("PK\x05\x06"), end]);
}
