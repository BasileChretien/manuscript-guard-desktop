// The page "Co-authors" against the engine: whom a page is made for, whose a file that came back is, and
// that what it says is recorded on a yes to it as it was shown, and never otherwise.

import {
  existsSync,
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
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { CoAuthorsOf, checksIn } from "../../src/co-authors/co-authors.ts";
import { commentsOf } from "../../src/co-authors/comments.ts";
import type { Look, Pages, Standing } from "../../src/co-authors/told.ts";
import type { Capabilities } from "../../src/engine/capabilities.ts";
import { Turns } from "../../src/project/turns.ts";
import {
  ADA,
  APPROVALS,
  BLAISE,
  comment,
  commented,
  look as lookAs,
  PAGES,
  returned,
  SOME_ANSWERED,
} from "../support/co-authors.ts";

const AUTHORS = `schema: manuscript-guard/authors/1
authors:
  - {given: Ada, family: Example, email: ada@example.org}
  - {given: Blaise, family: Sample}
  - {given: Cleo, family: Third}
`;
const SENTENCE = "We asked each person the same questions in the same order.";
const home = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文-")));
const paper = join(home, "論文 1");
const path = (file: string) => join(paper, file);
let engine: PinnedEngine;
let people: CoAuthorsOf;

beforeAll(async () => {
  engine = startPinnedEngine();
  mkdirSync(paper);
  const { ended } = engine.client.run(
    { command: "init", values: { title: "An invented paper" }, folder: paper },
    () => {},
  );
  expect(await ended).toMatchObject({ kind: "done", exit: 0 });
  writeFileSync(path("authors.yaml"), AUTHORS);
  const main = path("manuscript/main.md");
  writeFileSync(main, `${readFileSync(main, "utf8")}\n${SENTENCE}\n`);
  people = new CoAuthorsOf(new Turns(engine.client), paper);
  await people.look();
});
afterAll(async () => {
  await engine.stop();
  rmSync(home, { recursive: true, force: true });
});

function standing(): Standing {
  const { standing: told, failed } = people.state;
  if (!told || failed) throw new Error(JSON.stringify(failed));
  return told;
}
function made(): Pages {
  const last = people.state.made;
  if (!last || !("pages" in last)) throw new Error(JSON.stringify(last));
  return last.pages;
}
function shown(): Look {
  const { came } = people.state;
  if (!came?.look) throw new Error(JSON.stringify(came));
  return came.look;
}
const one = (name: string) => standing().people.find(({ by }) => by === name);
/** All that is on record of the answers and the comments. */
const record = () =>
  ["checks", "review"]
    .flatMap((folder) =>
      existsSync(path(folder))
        ? readdirSync(path(folder), { recursive: true, encoding: "utf8" }).map((file) =>
            join(folder, file),
          )
        : [],
    )
    .filter((file) => /\.(csv|ya?ml)$/.test(file))
    .map((file) => [file, readFileSync(path(file), "utf8")]);

/** What a page that was made here has in it. */
interface Page {
  bundle: string;
  by: string;
  built_on: string;
  person: { orcid: string };
  token: string;
  state: string;
  items: { id: string; digest: string; title: string }[];
  paper: { notes: { built_from: string; paragraphs: Record<string, unknown> } };
}
function pageOf(name: string): Page {
  const file = made().pages.find(({ by }) => by === name)?.path ?? "";
  const begins = "const BUNDLE = ";
  const line = readFileSync(file, "utf8")
    .split("\n")
    .find((text) => text.trimStart().startsWith(begins));
  if (!line) throw new Error(`${file} has no page in it`);
  return JSON.parse(line.trim().slice(begins.length).replace(/;$/, "")) as Page;
}

/** The file that the page saves, as it writes it itself, with `status` for each thing it asks. */
function saved(page: Page, status: string, change: object = {}): string {
  const file = join(home, `${page.by}-${status}.json`);
  const { built_from, paragraphs } = page.paper.notes;
  const at = "2026-12-28T09:00:00+09:00";
  const document = {
    schema: "manuscript-guard/checking-answers/3",
    ...{ bundle: page.bundle, by: page.by, built_on: page.built_on, orcid: page.person.orcid },
    ...{ token: page.token, state: page.state, saved_on: at, built_from, paragraphs },
    answers: page.items.map(({ id, digest, title }) => ({
      ...{ id, digest, title, status, at },
      note: status === "ok" ? "" : "the name is written otherwise",
    })),
    notes: [
      {
        ...{ id: "0123456789abcdef0123456789abcdef", document: "manuscript", block: "paragraph" },
        ...{ where: Object.keys(paragraphs)[0], anchored: "the same questions" },
        ...{ text: "Which ones?", at, built_from },
      },
    ],
    ...change,
  };
  writeFileSync(file, JSON.stringify(document));
  return file;
}

/** The names in it, and in what is in it. */
function namesIn(value: unknown): unknown {
  if (Array.isArray(value)) return value.length > 0 ? [namesIn(value[0])] : [];
  if (value === null || typeof value !== "object") return null;
  return Object.fromEntries(Object.entries(value).map(([name, one]) => [name, namesIn(one)]));
}

test("this engine can say what is in a file before it records it, so there is such a page", async () => {
  expect(checksIn((await engine.client.capabilities()) as Capabilities)).toBe(true);
});

test("pages are made for those that are ticked and for nobody else", async () => {
  expect(standing().refused).toBeNull();
  expect(standing().counts?.items).toBeGreaterThan(0);
  expect(standing().people.map(({ by, page }) => [by, page])).toEqual([
    [ADA, null],
    [BLAISE, null],
    ["Cleo Third", null],
  ]);
  expect(people.state.approvals).toHaveLength(3);
  people.tick([BLAISE, ADA]);
  await people.make();
  expect(made().refused).toBeNull();
  expect(made().pages.map(({ by }) => by)).toEqual([ADA, BLAISE]);
  for (const { path: file } of made().pages) expect(existsSync(file)).toBe(true);
  expect(one(ADA)?.page).toMatchObject({ there: true, asks_now: true });
  expect(one("Cleo Third")?.page).toBeNull();
  // The tests of the page have an engine of their own: what that says, this one says by the same names.
  expect(namesIn(made())).toMatchObject(namesIn(PAGES) as object);
  expect(namesIn(people.state.approvals)).toMatchObject(namesIn(APPROVALS) as object);
});

test("a file from a page made here is shown as such, and recorded once it is agreed to", async () => {
  const before = record();
  await people.bring([saved(pageOf(ADA), "wrong")]);
  const [file] = shown().files;
  expect(shown()).toMatchObject({ refused: null, written: false });
  expect(file).toMatchObject({ by: ADA, says_by: ADA, author: true, orcid_differs: false });
  expect(file?.page).toMatchObject({ built_for: ADA, asks_now: true });
  expect(file?.answers.every(({ became }) => became === "counts")).toBe(true);
  expect(file?.comments[0]?.filed).toMatchObject([{ text: "Which ones?" }]);
  expect(record()).toEqual(before);
  await people.record();
  expect(people.state.came).toMatchObject({ went: "recorded", look: { written: true } });
  expect(record()).not.toEqual(before);
  expect(one(ADA)?.answers.wrong).toBe(file?.answers.length);
  expect(one(ADA)?.comments).toEqual({ filed: 1, open: 1 });
  expect(standing().flags.map(({ by, from_page }) => [by, from_page])).toContainEqual([ADA, true]);
  const said = returned({ comments: file?.comments ?? [] });
  expect(namesIn(shown())).toMatchObject(namesIn(lookAs({ files: [said] })) as object);
  expect(namesIn(standing())).toMatchObject(
    namesIn({ ...SOME_ANSWERED, flags: SOME_ANSWERED.flags.slice(0, 1) }) as object,
  );
});

test("one that was changed to look as if it came from another page is not taken", async () => {
  const before = record();
  await people.bring([saved(pageOf(BLAISE), "ok", { token: pageOf(ADA).token })]);
  expect(shown().refused?.code).toBe("not-its-page");
  await people.record();
  expect(record()).toEqual(before);
});

test("one that names no page made here is shown as only claiming the name", async () => {
  await people.bring([saved(pageOf(BLAISE), "ok", { bundle: "made elsewhere" })]);
  expect(shown().refused).toBeNull();
  expect(shown().files[0]).toMatchObject({ says_by: BLAISE, page: null });
  await people.record();
  expect(people.state.came?.went).toBe("recorded");
  expect(one(BLAISE)?.not_from_a_page).toBe(one(BLAISE)?.answers.ok);
  expect(one(ADA)?.not_from_a_page).toBe(0);
});

test("what changed since it was shown is not recorded, and is shown as it is now", async () => {
  const page = pageOf(BLAISE);
  await people.bring([saved(page, "unsure")]);
  expect(shown().files[0]?.answers[0]?.replaces).toMatchObject({ status: "ok" });
  const before = record();
  const [item] = page.items;
  // The same file, in which there is another answer by now.
  const other = { ...item, status: "unsure", note: "no", at: "2026-12-29T09:00:00+09:00" };
  saved(page, "unsure", { answers: [other] });
  await people.record();
  expect(people.state.came?.went).toBe("changed");
  expect(record()).toEqual(before);
  expect(shown().files[0]?.answers).toMatchObject([{ note: "no" }]);
  await people.record();
  expect(people.state.came?.went).toBe("recorded");
  expect(record()).not.toEqual(before);
});

test("a file that is no file of answers is refused with why, and there is nothing to agree to", async () => {
  const file = join(home, "other.json");
  writeFileSync(file, "{}");
  await people.bring([file]);
  expect(shown()).toMatchObject({ refused: { says: expect.stringMatching(/\w/) }, written: false });
  const before = record();
  await people.record();
  expect(record()).toEqual(before);
});

/** The comments on record, as `review --json` says them now. */
async function comments() {
  const asks = { command: "review", values: { json: true }, folder: paper };
  const said = commentsOf(await engine.client.run(asks, () => {}).ended);
  if (!said) throw new Error("the comments cannot be read");
  return said;
}

test("a comment that came back is on record with its words and its place, until its paragraph is changed", async () => {
  const [hers] = (await comments()).filter(({ commenter }) => commenter === ADA);
  expect(hers).toMatchObject({ document: "manuscript", counts: { raised: 1, open: 1 } });
  const [asked] = hers?.raised ?? [];
  expect(asked).toMatchObject({
    ...{ finding: "Which ones?", anchored: "the same questions", block: "paragraph" },
    ...{ on_the_page: true, resolved_in_word: false, answered: false, answer: null },
    ...{ paragraph: "as-filed", replies: [] },
  });
  const main = path("manuscript/main.md");
  const text = readFileSync(main, "utf8");
  const line = text.split("\n").findIndex((one) => one.includes("the same questions")) + 1;
  expect(asked?.at).toEqual({ file: "manuscript/main.md", line });
  expect(asked?.findings.map(({ code }) => code)).toEqual(["comment-unanswered"]);
  // The tests of the page have an engine of their own, which says it by the same names.
  expect(Object.keys(hers ?? {}).sort()).toEqual(Object.keys(commented()).sort());
  expect(Object.keys(asked ?? {}).sort()).toEqual(Object.keys(comment()).sort());
  writeFileSync(main, text.replace(SENTENCE, `${SENTENCE} They took ten minutes.`));
  const [now] = (await comments()).filter(({ commenter }) => commenter === ADA);
  expect(now?.raised[0]).toMatchObject({ paragraph: "changed", answered: false });
});
