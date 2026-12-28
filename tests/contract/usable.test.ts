// What the text of a paper can use, as the pinned engine lists it: the app reads all of it, and shows as
// a value what the engine resolves, and nothing else. What the engine offers at the cursor is all of that.

import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import {
  type PinnedEngine,
  PinnedLanguageServer,
  startPinnedEngine,
} from "../../scripts/pinned-engine.ts";
import { LiveChecks } from "../../src/engine/live.ts";
import type { Format } from "../../src/engine/texts.ts";
import { readReport } from "../../src/findings/findings.ts";
import { codesIn } from "../../src/write/codes.ts";
import { type Offer, readOffers, sought } from "../../src/write/offers.ts";
import { placeFor, putting } from "../../src/write/putting.ts";
import { type Result, readUsable, type Usable, type Work } from "../../src/write/usable.ts";
import { UsableNow } from "../../src/write/usable-now.ts";
import { analysed } from "../support/analysis.ts";

const FILE = "manuscript/main.md";
const SLOW = { timeout: 60_000, interval: 50 };
const home = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文-")));
const paper = join(home, "論文 #1 100%");
const TEXT =
  "Mean {{results.age.mean}} years.\n\n{{table.baseline}}\n\nSee {{ref.table.baseline}}.\n";

let engine: PinnedEngine;
let shell: PinnedLanguageServer;
let live: LiveChecks;
let usable: Usable;

const run = (command: string, values: object) =>
  engine.client.run({ command, values: { ...values }, folder: paper }, () => {}).ended;
const write = (text: string) => writeFileSync(join(paper, FILE), text);
/** Each code the app shows as a value in this text, and what it shows. */
const shown = (text: string) =>
  codesIn(text, usable).map(({ from, to, shows }) => [text.slice(from, to), shows]);

beforeAll(async () => {
  engine = startPinnedEngine();
  shell = new PinnedLanguageServer();
  live = new LiveChecks(shell);
  mkdirSync(paper);
  expect(await run("init", { title: "An invented paper" })).toMatchObject({ exit: 0 });
  await analysed(paper);
  write(TEXT);
  live.begin(paper);
  await vi.waitFor(() => expect(live.state.kind).toBe("on"), SLOW);
  const got = await live.usable(paper, FILE);
  const read = got && "said" in got ? readUsable(got.said) : null;
  if (!read) throw new Error(`it cannot be read: ${JSON.stringify(got)}`);
  usable = read;
});
afterAll(async () => {
  live.leave();
  await Promise.all([engine.stop(), shell.stop()]);
  rmSync(home, { recursive: true, force: true });
});

test("the list has the results with what each is, and the works", () => {
  expect(usable.why).toBeNull();
  const file = "results/01_main.json";
  const script = "analysis/01_main.py";
  const { results, works } = usable;
  expect(results.get("results.age.mean")).toMatchObject({
    ...{ kind: "value", shown: "63.4", unit: "years", file, script },
  });
  expect(results.get("results.ror.ci_low")).toMatchObject({
    ...{ shown: "2.10", bounds: { of: "results.ror.point", end: "low", level: "95%" } },
  });
  expect(results.get("table.baseline")).toMatchObject({ kind: "table", title: "Who took part" });
  expect(results.get("ref.table.baseline")).toMatchObject({ kind: "pointer", shown: "Table 1" });
  expect(results.get("num.table.baseline")).toMatchObject({ kind: "number", shown: "1" });
  expect(results.get("method.model")).toMatchObject({ kind: "step", shown: "", script });
  expect(works.get("smith2020")).toMatchObject({
    shown: "Smith and Ito, 2020",
    title: "On visits",
  });
  expect(works.get("tanaka2021")?.shown).toBe("Müller et al., 2021");
});

test("each is shown in the text as the engine says to write it", () => {
  const all = [...usable.results.values(), ...usable.works.values()];
  expect(all.length).toBeGreaterThanOrEqual(10);
  for (const { written, name } of all) {
    // A citation keeps the brackets around it.
    const code = written.replace(/^\[(.*)\]$/, "$1");
    expect(shown(`Of ${written}.`), name).toEqual([[code, expect.stringMatching(/./)]]);
  }
});

test("what is shown as a value is what the check resolves, and what stays a code it finds", async () => {
  const codes = [
    ...["{{results.age.mean}}", "{{ results.age.mean }}", "{{results.age.meen}}"],
    ...["{{results.age}}", "{{results.age.mean.}}", "{{results.Age.mean}}", "{{ref.table.other}}"],
    ...["@smith2020", "[see @smith2020, p. 4]", "[-@tanaka2021]", "@smith2020b", "@smith2020は"],
    ...["@{smith2020}さん", "@{doi:10.1016/S0140-6736(20)30183-5}", "x@smith2020", "x.@nobody"],
    ...["so...@smith2020", "so...@nobody", "@smith2020-1", "As in @smith2020.", "@smith2020:"],
  ];
  write(`${TEXT}\n${codes.join("\n\n")}\n`);
  const outcome = await run("check", { json: true });
  const report = outcome.kind === "done" ? readReport(outcome.json) : null;
  const first = TEXT.split("\n").length + 1;
  const wrong =
    /^(unresolved-binding|malformed-placeholder|ref-number-unknown|citation-unresolved)$/;
  const lines = new Set(
    report?.findings
      .filter((one) => wrong.test(one.code))
      .flatMap((one) => [one, ...one.parts])
      .flatMap(({ place }) => (place?.kind === "line" ? [place.line] : [])),
  );
  const found = codes.filter((_, at) => lines.has(first + 2 * at));
  const asWritten = codes.filter((one) => shown(one).length === 0);
  // An address is no citation, and there is nothing to find in it.
  const address = ["x@smith2020", "x.@nobody"];
  expect(asWritten.filter((one) => !address.includes(one))).toEqual(found);
  write(TEXT);
});

test("another value of the analysis is listed once the app asks again, and why where it cannot be", async () => {
  const now = new UsableNow(live, paper);
  now.opened(FILE);
  const mean = () => now.state.usable?.results.get("results.age.mean")?.shown;
  await vi.waitFor(() => expect(mean()).toBe("63.4"), SLOW);
  const results = join(paper, "results", "01_main.json");
  const before = readFileSync(results, "utf8");
  writeFileSync(results, before.replace('"63.4"', '"64.0"').replace("63.42", "64.04"));
  await now.ask();
  expect(mean()).toBe("64.0");
  writeFileSync(results, "{");
  await now.ask();
  expect(now.state).toEqual({
    usable: null,
    why: { kind: "refused", said: expect.stringContaining("01_main.json") },
    late: false,
  });
  writeFileSync(results, before);
});

/** What is offered where `|` stands: each name, with the text as it is once that one is chosen. */
async function chosen(marked: string, file = FILE, format: Format = "markdown") {
  const at = marked.indexOf("|");
  const text = marked.replace("|", "");
  const open = live.follow({ project: paper, file, format, heard: () => {} });
  open.now(text, text);
  const said = await live.offered({ project: paper, file }, text, at);
  open.end();
  const offers = readOffers(said, text);
  if (!offers) return null;
  const { from, to, all } = offers;
  return new Map(all.map((one) => [one.name, text.slice(0, from) + one.text + text.slice(to)]));
}

test("where a name is typed the engine offers all there are, and a choice writes it whole", async () => {
  for (const [marked, before, after] of [
    ["結果 {{| years.\n", "結果 ", " years.\n"],
    ["Of {{results.age.|}} years.\n", "Of ", " years.\n"],
  ] as const) {
    const offered = await chosen(marked);
    expect([...(offered?.keys() ?? [])].sort()).toEqual([...usable.results.keys()].sort());
    for (const [name, text] of offered ?? []) {
      expect(text).toBe(`${before}${usable.results.get(name)?.written}${after}`);
    }
  }
  for (const marked of ["As before [@|].\n", "As before [@smith2020; @tan|].\n"]) {
    const offered = await chosen(marked);
    expect([...(offered?.keys() ?? [])].sort()).toEqual([...usable.works.keys()].sort());
    for (const [name, text] of offered ?? []) {
      const key = usable.works.get(name)?.written.slice(1, -1);
      expect(text).toBe(marked.replace(/@\w*\|/, () => String(key)));
    }
  }
});

test("in LaTeX too, and nothing where no name is typed", async () => {
  const tex = (marked: string) => chosen(marked, "manuscript/main.tex", "latex");
  const mean = await tex("Aged \\mg{re|} years.\n");
  expect(mean?.get("results.age.mean")).toBe("Aged \\mg{results.age.mean} years.\n");
  expect((await tex("Aged \\mg{|\n"))?.get("results.age.mean")).toBe(
    "Aged \\mg{results.age.mean}\n",
  );
  expect((await tex("As before \\cite{smith2020,|}.\n"))?.get("tanaka2021")).toBe(
    "As before \\cite{smith2020,tanaka2021}.\n",
  );
  for (const marked of ["Of 120 {| patients.\n", "To name@|\n", "Of |120.\n", "{{a}} |b\n"]) {
    expect(await chosen(marked), marked).toBeNull();
  }
});

test("what is typed is found among them by its name, its value, its title and its author", async () => {
  const text = "{{\n\n[@\n";
  const open = live.follow({ project: paper, file: FILE, format: "markdown", heard: () => {} });
  open.now(text, text);
  const at = async (offset: number) =>
    readOffers(await live.offered({ project: paper, file: FILE }, text, offset), text)?.all ?? [];
  const names = (all: readonly Offer[], typed: string) =>
    sought(all, typed).map(({ name }) => name);
  const [results, works] = [await at(2), await at(6)];
  open.end();
  expect(names(results, "63.4")).toEqual(["results.age.mean"]);
  expect(names(results, "took part")).toContain("table.baseline");
  expect(names(works, "muller")).toEqual(["tanaka2021"]);
  expect(names(works, "visits")).toEqual(["smith2020"]);
});

/** The text once this one is chosen under a button, with the cursor where `|` stands. */
function put(marked: string, of: Result | Work, from = usable, format: Format = "markdown") {
  const at = marked.indexOf("|");
  const here = { text: marked.replace("|", ""), from: at, to: at };
  const place = placeFor(here, of.kind === "work" ? "work" : "result", format, from);
  const change = putting(place, of);
  return here.text.slice(0, change.from) + change.text + here.text.slice(change.to);
}

test("where a name was begun, a button writes what a choice from the engine's own list does", async () => {
  const tex = "manuscript/main.tex";
  const got = await live.usable(paper, tex);
  const inTex = got && "said" in got ? readUsable(got.said) : null;
  if (!inTex) throw new Error("the engine lists nothing for LaTeX");
  const [mean, tanaka] = ["results.age.mean", "tanaka2021"];
  for (const [name, marked, file, format] of [
    ...[
      ...["Aged {{|", "Aged {{me|", "Aged {{mean age|", "Aged {{me|}}.", "Aged {{ me| }}."],
      ...["Aged {{|}} years.", "Aged {{me| years.", "Aged {{res|ults.age.low}}.", "Aged {{me|}."],
    ].map((one) => [mean, one, FILE, "markdown"] as const),
    ...[
      ...["As @smi|", "As @smi| says.", "As [@smi|].", "As [@|].", "As [@smith2020; @|]."],
      ...["As [@no|body].", "As @no|body: so.", "As @no|body. So.", "As [@{no|body}]."],
    ].map((one) => [tanaka, one, FILE, "markdown"] as const),
    ...[
      ...["Aged \\mg{|", "Aged \\mg{me|", "Aged \\mg{me|}.", "Aged \\mg{results.a|ge.low}."],
      ...["\\textbf{\\mg{me|}}", "\\footnote{They were \\mg{me|.}", "Aged \\mg[1]{me| years."],
    ].map((one) => [mean, one, tex, "latex"] as const),
    ...[
      ...["As \\cite{|}.", "As \\cite{no|body}.", "As \\cite{smith2020,|}."],
      ...["As \\citep[see][p. 4]{smith2020, no|body}.", "As \\cite{no|body, smith2020}."],
    ].map((one) => [tanaka, one, tex, "latex"] as const),
  ]) {
    const from = format === "latex" ? inTex : usable;
    const of = from.results.get(name) ?? from.works.get(name);
    if (!of) throw new Error(`the engine does not list ${name}`);
    const offered = (await chosen(marked, file, format))?.get(name);
    // The spaces that stood in the braces stay, and mean nothing there.
    const written = put(marked, of, from, format).replace(/\{\{ (\S+) \}\}/, "{{$1}}");
    expect(written, marked).toBe(offered);
  }
  // Where the engine lists nothing, no name was begun: it goes where the cursor is.
  const work = usable.works.get(tanaka);
  if (!work) throw new Error("the paper has other works");
  for (const marked of ["As me@smi|", "As `@smi|", "As \\@smi|", "As |@smi"]) {
    expect(await chosen(marked), marked).toBeNull();
    expect(put(marked, work), marked).toBe(marked.replace("|", "[@tanaka2021]"));
  }
});

test("what is put in the text by a button is what the engine resolves, also inside a citation", async () => {
  const [mean, table] = [
    usable.results.get("results.age.mean"),
    usable.results.get("table.baseline"),
  ];
  const work = usable.works.get("tanaka2021");
  if (!mean || !table || !work) throw new Error("the paper has other results");
  const lines = [
    ...[put("Aged |.", mean), put("Aged {{me|}}.", mean), put("|", table)],
    ...[put("As before |.", work), put("As before [@tan|].", work)],
    ...[put("[@smith2020|]", work), put("[see @smith2020, p. |4]", work)],
    ...[put("As @smith2020| says.", work), put("As @smith2020 [p. 4|] says.", work)],
  ];
  expect(lines).toEqual([
    ...["Aged {{results.age.mean}}.", "Aged {{results.age.mean}}.", "{{table.baseline}}"],
    ...["As before [@tanaka2021].", "As before [@tanaka2021]."],
    ...["[@smith2020; @tanaka2021]", "[see @smith2020, p. 4; @tanaka2021]"],
    ...["As @smith2020 [@tanaka2021] says.", "As @smith2020 [p. 4; @tanaka2021] says."],
  ]);
  const tex = "manuscript/main.tex";
  const got = await live.usable(paper, tex);
  const inTex = got && "said" in got ? readUsable(got.said) : null;
  const [texMean, texWork] = [inTex?.results.get(mean.name), inTex?.works.get(work.name)];
  if (!inTex || !texMean || !texWork) throw new Error("the engine lists something else for LaTeX");
  for (const [marked, of, after] of [
    ["Aged |.", texMean, "Aged \\mg{results.age.mean}."],
    ["Aged \\mg{me|}.", texMean, "Aged \\mg{results.age.mean}."],
    ["As before |.", texWork, "As before \\cite{tanaka2021}."],
    ["As before \\cite{smith2020|}.", texWork, "As before \\cite{smith2020,tanaka2021}."],
    ["As before \\cite{|smith2020}.", texWork, "As before \\cite{tanaka2021,smith2020}."],
    ["As before \\cite{smith2020,|}.", texWork, "As before \\cite{smith2020,tanaka2021}."],
  ] as const) {
    expect(put(marked, of, inTex, "latex"), marked).toBe(after);
  }
  // The check resolves all of it.
  write(`${TEXT}\n${lines.join("\n\n")}\n`);
  const outcome = await run("check", { json: true });
  const report = outcome.kind === "done" ? readReport(outcome.json) : null;
  const wrong = /^(unresolved-binding|malformed-placeholder|citation-unresolved)$/;
  expect(report?.findings.filter(({ code }) => wrong.test(code))).toEqual([]);
  write(TEXT);
});
