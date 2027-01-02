// The words of a Word file that the engine wrote.

import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

const TEXT = "word/document.xml";
/** What the list of an archive ends with, and what each line of that list begins with. */
const END = Buffer.from("PK\x05\x06", "latin1");
const ENTRY = Buffer.from("PK\x01\x02", "latin1");
const SIGNS: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&amp;": "&" };

/** A line for each paragraph. It fails for what is no Word file. */
export function wordsOf(file: string): string {
  const paragraphs = textOf(readFileSync(file)).split("</w:p>");
  const said = paragraphs.map((one) =>
    [...one.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map(([, words]) => words).join(""),
  );
  return said.join("\n").replace(/&(?:lt|gt|quot|amp);/g, (sign) => SIGNS[sign] ?? sign);
}

function textOf(archive: Buffer): string {
  const end = archive.lastIndexOf(END);
  if (end < 0) throw new Error("it is no Word file");
  let at = archive.readUInt32LE(end + 16);
  while (archive.subarray(at, at + 4).equals(ENTRY)) {
    const [name, more, note] = [28, 30, 32].map((one) => archive.readUInt16LE(at + one));
    const next = at + 46 + (name ?? 0) + (more ?? 0) + (note ?? 0);
    if (archive.toString("utf-8", at + 46, at + 46 + (name ?? 0)) === TEXT) {
      const from = archive.readUInt32LE(at + 42);
      const begins = from + 30 + archive.readUInt16LE(from + 26) + archive.readUInt16LE(from + 28);
      const packed = archive.subarray(begins, begins + archive.readUInt32LE(at + 20));
      const isPacked = archive.readUInt16LE(at + 10) !== 0;
      return (isPacked ? inflateRawSync(packed) : packed).toString("utf-8");
    }
    at = next;
  }
  throw new Error(`it has no ${TEXT}`);
}
