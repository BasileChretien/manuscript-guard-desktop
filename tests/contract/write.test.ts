// The page for writing against the pinned engine: the files of a new paper are listed, and each is
// read and saved as the page has it done.

import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { type Got, Texts } from "../../src/engine/texts.ts";
import { Writing } from "../../src/write/writing.ts";
import { holding } from "../support/holding.ts";
import { editors, noChecks, StandInFolder } from "../support/writing.ts";

const MAIN = "manuscript/main.md";
const home = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文-")));
const paper = join(home, "論文 1");
let engine: PinnedEngine;
let texts: Texts;

beforeAll(async () => {
  engine = startPinnedEngine();
  texts = new Texts(engine.client);
  mkdirSync(paper);
  const { ended } = engine.client.run(
    { command: "init", values: { title: "An invented paper" }, folder: paper },
    () => {},
  );
  expect(await ended).toMatchObject({ kind: "done", exit: 0 });
});
afterAll(async () => {
  await engine.stop();
  rmSync(home, { recursive: true, force: true });
});

const path = (file: string) => join(paper, file);

function given<Value>(got: Got<Value>): Value {
  if (got.kind !== "given") throw new Error(JSON.stringify(got));
  return got.value;
}

const read = async (file = MAIN) => given(await texts.read(paper, file));

test("the files of a new paper are listed, and the first is the paper", async () => {
  const { files, leftOut } = given(await texts.files(paper));
  expect(files[0]).toMatchObject({ file: MAIN, part: "main", format: "markdown", namedBy: null });
  expect(files[0]?.digest).toBe((await read()).digest);
  expect(leftOut).toEqual([]);
});

test("a file a script writes is left out, with the script's name", async () => {
  mkdirSync(path("manuscript/tables"), { recursive: true });
  writeFileSync(path("manuscript/tables/t1.md"), "| a |\n|---|\n| 1 |\n");
  writeFileSync(path("analysis/02_tables.R"), 'writeLines(tab, "manuscript/tables/t1.md")\n');
  const { files, leftOut } = given(await texts.files(paper));
  expect(leftOut).toEqual([
    { file: "manuscript/tables/t1.md", why: "analysis", script: "analysis/02_tables.R" },
  ]);
  expect(files.map(({ file }) => file)).not.toContain("manuscript/tables/t1.md");
  // And it is not saved by its name either.
  const refused = await texts.save(paper, "manuscript/tables/t1.md", { text: "", digest: "" });
  expect(refused.kind).toBe("refused");
});

test.each([
  ["of Unix", "# 結果\n\nOne.\n"],
  ["of Windows", "# 結果\r\n\r\nOne.\r\n"],
  ["of both", "# 結果\r\n\nOne.\r\nTwo.\n"],
  ["and no last one", "# 結果\n\nOne."],
  ["and a mark at its start", "\ufeff# 結果\r\n\r\nOne.\r\n"],
])("a text with the line ends %s is saved as it was read, byte for byte", async (_name, text) => {
  writeFileSync(path(MAIN), text);
  const before = readFileSync(path(MAIN));
  const file = await read();
  expect(file.text).toBe(text.replace("\ufeff", "").replaceAll("\r\n", "\n"));
  expect(await texts.save(paper, MAIN, file)).toEqual({ kind: "saved", digest: file.digest });
  expect(readFileSync(path(MAIN)).equals(before)).toBe(true);
});

test("a file that is no longer the one that was read is not written", async () => {
  writeFileSync(path(MAIN), "One.\n");
  const { digest } = await read();
  writeFileSync(path(MAIN), "Somebody else's.\n");
  const saved = await texts.save(paper, MAIN, { text: "Mine.\n", digest });
  expect(saved).toEqual({ kind: "changed", digest: (await read()).digest });
  expect(readFileSync(path(MAIN), "utf8")).toBe("Somebody else's.\n");
});

test("one that is gone is not made again", async () => {
  const more = "manuscript/more.md";
  writeFileSync(path(more), "More.\n");
  const { digest } = await read(more);
  rmSync(path(more));
  const saved = await texts.save(paper, more, { text: "Mine.\n", digest });
  // Whichever it says, the page keeps the text and asks nothing of the file.
  expect(["changed", "refused"]).toContain(saved.kind);
  if (saved.kind === "changed") expect(saved.digest).toBeNull();
});

test("one that Windows does not let be written is said to be so, in words", async () => {
  const { digest } = await read();
  chmodSync(path(MAIN), 0o444);
  try {
    const saved = await texts.save(paper, MAIN, { text: "Mine.\n", digest });
    expect(saved).toMatchObject({ kind: "held", said: expect.stringContaining("main.md") });
  } finally {
    chmodSync(path(MAIN), 0o666);
  }
});

test("one that another program has as it comes back is listed, and is read once it is let go", async () => {
  const back = "manuscript/zz-back.md";
  writeFileSync(path(back), "One.\n");
  const { unsaved, aside } = new StandInFolder();
  const written = new Writing(engine.client, unsaved, aside, noChecks(), editors().edit).of(paper);
  await written.enter();
  await written.open(back);
  rmSync(path(back));
  await written.look();
  expect(written.gone).toHaveLength(1);
  const letGo = await holding(path(back), "One.\n");
  try {
    await written.look();
    expect(written.gone).toEqual([]);
    expect(written.state.at?.state.other).toMatchObject({ kind: "unread" });
  } finally {
    await letGo();
  }
  await written.look();
  expect(written.state.at?.state).toMatchObject({ other: null, unsaved: false });
  rmSync(path(back));
});

test("no name leads out of the paper", async () => {
  writeFileSync(join(home, "outside.md"), "Outside.\n");
  for (const file of ["../outside.md", join(home, "outside.md"), "paper.yaml", ""]) {
    expect((await texts.read(paper, file)).kind).toBe("refused");
    expect((await texts.save(paper, file, { text: "", digest: "" })).kind).toBe("refused");
  }
});

test("it is saved while a check runs, and the check goes on", async () => {
  const { digest } = await read();
  const { ended } = engine.client.run({ command: "check", values: {}, folder: paper }, () => {});
  const first = await Promise.race([
    ended.then(() => "the check"),
    texts.save(paper, MAIN, { text: "# During\n", digest }).then(({ kind }) => kind),
  ]);
  expect(first).toBe("saved");
  expect((await ended).kind).toBe("done");
});

test("the page saves what is typed, half a character among it, and takes a change from outside", async () => {
  writeFileSync(path(MAIN), "One.\r\n\r\nTwo.\r\n");
  const { unsaved, aside } = new StandInFolder();
  const { edit, made } = editors();
  const written = new Writing(engine.client, unsaved, aside, noChecks(), edit).of(paper);
  await written.enter();
  const { at } = written.state;
  at?.show({ dataset: {} } as HTMLElement, { text: "The text", offers: "" });
  expect(made[0]?.text).toBe("One.\n\nTwo.\n");
  made[0]?.type("One \ud83d.\n\nTwo.\n");
  expect(await at?.save()).toBe(true);
  const mended = "One \ufffd.\r\n\r\nTwo.\r\n";
  expect(readFileSync(path(MAIN), "utf8")).toBe(mended);
  // The engine takes no such text by itself, which is why the page mends it.
  const half = { text: "\ud83d", digest: (await read()).digest };
  expect((await texts.save(paper, MAIN, half)).kind).toBe("refused");
  expect(readFileSync(path(MAIN), "utf8")).toBe(mended);
  writeFileSync(path(MAIN), "One.\r\n\r\nTwo, longer.\r\n");
  await written.look();
  expect(made[0]?.text).toBe("One.\n\nTwo, longer.\n");
  expect(at?.state).toMatchObject({ unsaved: false, other: null });
});
