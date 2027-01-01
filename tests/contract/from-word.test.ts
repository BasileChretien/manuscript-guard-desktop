// A Word file that a co-author sent back, against the engine: it says what the file brings with nothing
// written, and on a yes writes what it had said, or nothing where the paper is not what it was.

import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine, startPython } from "../../scripts/pinned-engine.ts";
import { CoAuthorsOf } from "../../src/co-authors/co-authors.ts";
import { namesIn, showsWord, type WordLook } from "../../src/co-authors/word-file.ts";
import type { Capabilities } from "../../src/engine/capabilities.ts";
import { toldOf } from "../../src/panel/told.ts";
import { Turns } from "../../src/project/turns.ts";
import { ADA, BLAISE, brings, IMPORTS, wrote } from "../support/co-authors.ts";
import { HAS_PANDOC } from "../support/pandoc.ts";
import { panelOf } from "../support/panel-answers.ts";

const SENTENCE = "We asked each person the same questions in the same order.";
const SAYS = SENTENCE.replace("the same order", "another order");
const GOES = "This paragraph is one that a reader can do without.";
const AUTHORS = `schema: manuscript-guard/authors/1
authors:
  - {given: Ada, family: Example}
  - {given: Blaise, family: Sample}
`;
/** What a person does to the file in Word: a sentence in other words, and a paragraph that goes, both
 * tracked, and a comment. `argv`: the file, where the new one goes, and the words. */
const IN_WORD = `
import re, sys, zipfile
source, target, sentence, says, goes, ada, blaise = sys.argv[1:]
W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
at = 'w:date="2026-12-30T09:00:00Z"'
def run(xml, words):
    found = re.search(r"<w:r>(?:(?!</w:r>).)*?" + re.escape(words) + r"</w:t></w:r>", xml, re.S)
    if not found:
        sys.exit("not in the file: " + words)
    return found[0]
def gone(text):
    return text.replace("<w:t", "<w:delText").replace("</w:t>", "</w:delText>")
def change(xml):
    was = run(xml, sentence)
    who = f'w:author="{ada}" {at}'
    now = (f'<w:commentRangeStart w:id="900"/><w:del w:id="901" {who}>{gone(was)}</w:del>'
           f'<w:ins w:id="902" {who}>{was.replace(sentence, says)}</w:ins>'
           '<w:commentRangeEnd w:id="900"/><w:r><w:commentReference w:id="900"/></w:r>')
    xml = xml.replace(was, now, 1)
    was = run(xml, goes)
    return xml.replace(was, f'<w:del w:id="903" {who}>{gone(was)}</w:del>', 1)
def noted(xml):
    said = (f'<w:comment xmlns:w="{W}" w:id="900" w:author="{blaise}" {at}>'
            '<w:p><w:r><w:t>Is this so?</w:t></w:r></w:p></w:comment></w:comments>')
    if xml.rstrip().endswith("/>"):
        return xml.rstrip()[:-2] + ">" + said
    return xml.replace("</w:comments>", said, 1)
with zipfile.ZipFile(source) as old, zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as new:
    for name in old.namelist():
        held = old.read(name)
        if name == "word/document.xml":
            held = change(held.decode("utf-8")).encode("utf-8")
        if name == "word/comments.xml":
            held = noted(held.decode("utf-8")).encode("utf-8")
        new.writestr(name, held)
`;
const home = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文-")));
const paper = join(home, "論文 1");
const text = join(paper, "manuscript", "main.md");
const back = join(home, "back 前.docx");
let engine: PinnedEngine;
let turns: Turns;
let people: CoAuthorsOf;
/** What names all that the file had been shown to bring. */
let first: string | null = null;
/** For what asks the engine four things, one after the other, on a computer that is busy. */
const LONG = 300_000;

beforeAll(async () => {
  engine = startPinnedEngine();
  turns = new Turns(engine.client);
  people = new CoAuthorsOf(turns, paper, panelOf(turns));
  mkdirSync(paper);
  await runs("init", { title: "An invented paper" });
  writeFileSync(join(paper, "authors.yaml"), AUTHORS);
  writeFileSync(text, `${readFileSync(text, "utf8")}\n${SENTENCE}\n\n${GOES}\n`);
  if (!HAS_PANDOC) return;
  await runs("build", { offline: true, skip_checks: true });
  const folder = join(paper, "build");
  // It is called otherwise where the checks are not clean.
  const built = readdirSync(folder).find((name) => /^manuscript\..*docx$/.test(name));
  if (!built) throw new Error(`no Word file in ${readdirSync(folder)}`);
  await python(["-c", IN_WORD, join(folder, built), back, SENTENCE, SAYS, GOES, ADA, BLAISE]);
}, LONG);
afterAll(async () => {
  await engine.stop();
  rmSync(home, { recursive: true, force: true });
});

async function runs(command: string, values: Record<string, unknown>): Promise<void> {
  const { ended } = engine.client.run({ command, values, folder: paper } as never, () => {});
  expect(await ended).toMatchObject({ kind: "done", exit: 0 });
}
function python(args: string[]): Promise<void> {
  const child = startPython(["-X", "utf8", ...args]);
  let said = "";
  child.stderr.on("data", (part) => {
    said += String(part);
  });
  child.stdin.end();
  return new Promise((done, fail) => {
    child.once("exit", (code) => (code === 0 ? done() : fail(new Error(said))));
  });
}
function shown(): WordLook {
  const { inWord } = people.state;
  if (!inWord?.look) throw new Error(JSON.stringify(inWord));
  return inWord.look;
}
const reads = () => readFileSync(text, "utf8");

test("the engine can be held to what was shown, and the stand-in is made as its own is", async () => {
  const capabilities = (await engine.client.capabilities()) as Capabilities;
  const importing = capabilities.commands.find(({ name }) => name === "import") ?? null;
  expect(showsWord(importing)).toBe(true);
  for (const [name, one] of Object.entries(IMPORTS.arguments.properties))
    expect(importing?.arguments.properties[name]).toMatchObject(one);
});

test.skipIf(!HAS_PANDOC)("what it brings is said with nothing written", async () => {
  const before = reads();
  await people.bringWord(back);
  const look = shown();
  first = look.fingerprint;
  expect(reads()).toBe(before);
  expect(look).toMatchObject({ applied: false, agreed: null, part: "main", refused: null });
  expect(namesIn(look)).toEqual([ADA, BLAISE]);
  expect(look.screened.said).toEqual([]);
  expect(look.changes).toMatchObject([
    { file: "manuscript/main.md", was: SENTENCE, now: SAYS, moved: false, plain: [] },
  ]);
  expect(look.left).toMatchObject([{ kind: "deleted", items: [{ what: "paragraph", was: GOES }] }]);
  expect(look.comments).toMatchObject([{ by: BLAISE, text: "Is this so?", round: null }]);
  expect(look.records).toMatchObject([{ new: [expect.any(String)], kept: 0, refused: null }]);
  // The stand-in of the other tests has each thing that the engine says, by the same name.
  const names = (one: object | undefined) => Object.keys(one ?? {});
  const stand = brings();
  expect(names(look)).toEqual(expect.arrayContaining(names(stand)));
  for (const part of ["changes", "comments", "records"] as const)
    expect(names(look[part][0])).toEqual(expect.arrayContaining(names(stand[part][0])));
});

test.skipIf(!HAS_PANDOC)(
  "where the text was changed since, the yes writes nothing, and the page has it as it is",
  async () => {
    const before = reads();
    const mine = before.replace("An invented", "An imagined");
    expect(mine).not.toBe(before);
    writeFileSync(text, mine);
    await people.putIn();
    expect(reads()).toBe(mine);
    expect(people.state.inWord?.went).toBe("changed");
    expect(shown()).toMatchObject({ applied: false, agreed: false });
    expect(shown().fingerprint).not.toBe(first);
    writeFileSync(text, before);
  },
  LONG,
);

test.skipIf(!HAS_PANDOC)(
  "where the text is what it was again, the file brings what it had been shown to",
  async () => {
    await people.bringWord(back);
    expect(shown().fingerprint).toBe(first);
  },
);

test.skipIf(!HAS_PANDOC)(
  "the yes writes what was shown, and puts the comment on record",
  async () => {
    const before = reads();
    await people.putIn();
    expect(people.state.inWord?.went).toBe("recorded");
    expect(shown()).toMatchObject({ applied: true, agreed: true, fingerprint: null });
    expect(Object.keys(shown())).toEqual(expect.arrayContaining(Object.keys(wrote())));
    expect(reads()).toBe(before.replace(SENTENCE, SAYS));
    expect(reads()).toContain(GOES);
    const asks = { command: "review", values: { json: true }, folder: paper };
    const told = toldOf(await turns.run(asks, () => {}).ended);
    expect(told?.comments).toMatchObject([
      { commenter: BLAISE, raised: [{ finding: "Is this so?", answered: false }] },
    ]);
  },
  LONG,
);

test.skipIf(!HAS_PANDOC)(
  "once it is in, it brings nothing more that could be written but by reading it all the same",
  async () => {
    await people.bringWord(back);
    expect(shown()).toMatchObject({ changes: [], refused: { force: true } });
    expect(shown().records).toMatchObject([{ new: [], extended: [], kept: 1 }]);
  },
);

test.skipIf(!HAS_PANDOC)(
  "a Word file that no build made is refused in the engine's words, and read no further",
  async () => {
    const other = join(home, "other.docx");
    const made = `import sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as old, zipfile.ZipFile(sys.argv[2], "w") as new:
    for name in old.namelist():
        if not name.startswith(("customXml/", "docProps/custom")):
            new.writestr(name, old.read(name))`;
    await python(["-c", made, back, other]);
    await people.bringWord(other);
    const { inWord } = people.state;
    expect(inWord?.look?.refused ?? inWord?.failed).toBeTruthy();
    expect(inWord?.look?.changes ?? []).toEqual([]);
  },
);
