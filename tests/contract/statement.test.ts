// From an author's yes to the statement in the paper, against the pinned engine: the code the engine gives
// is put in the text where the page finds a place for it, is saved, and is then what the engine prints.

import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type PinnedEngine, startPinnedEngine } from "../../scripts/pinned-engine.ts";
import { UseOfAi } from "../../src/ai-use/ai-use.ts";
import { askedOf, begun } from "../../src/ai-use/declaring.ts";
import type { AiUse } from "../../src/ai-use/told.ts";
import { Turns } from "../../src/project/turns.ts";
import { suits } from "../../src/write/alone.ts";
import { Writing } from "../../src/write/writing.ts";
import { CHAT } from "../support/ai-use.ts";
import { editors, noChecks, StandInFolder } from "../support/writing.ts";

const ADA = "Ada Example";
const home = realpathSync.native(mkdtempSync(join(tmpdir(), "manuscript-guard-test-論文-")));
let engine: PinnedEngine;

beforeAll(() => {
  engine = startPinnedEngine();
});
afterAll(async () => {
  await engine.stop();
  rmSync(home, { recursive: true, force: true });
});

function told(page: UseOfAi): AiUse {
  if (!page.state.told) throw new Error(JSON.stringify(page.state.failed));
  return page.state.told;
}

test.each([
  {
    format: "markdown",
    main: "manuscript/main.md",
    was: "---\r\ntitle: One\r\n---\r\n\r\n# Methods\r\n\r\nWe asked them why,\r\nand they said.\r\n\r\n- one\r\n\r\n- two\r\n",
    behind: "We asked",
    now: "---\r\ntitle: One\r\n---\r\n\r\n# Methods\r\n\r\nWe asked them why,\r\nand they said.\r\n\r\n@@\r\n\r\n- one\r\n\r\n- two\r\n",
  },
  {
    format: "latex",
    main: "manuscript/main.tex",
    was: "\\documentclass{article}\n\\begin{document}\n\\section{Methods}\nWe asked them why,\nand they said.\n\\end{document}\n",
    behind: "We asked",
    now: "\\documentclass{article}\n\\begin{document}\n\\section{Methods}\nWe asked them why,\nand they said.\n\n@@\n\n\\end{document}\n",
  },
] as const)(
  "in $format it is put, saved and found by the engine",
  async (given) => {
    const paper = join(home, `論文 ${given.format}`);
    const path = (file: string) => join(paper, file);
    mkdirSync(path("manuscript"), { recursive: true });
    writeFileSync(
      path("paper.yaml"),
      "schema: manuscript-guard/paper/1\ntitle: An invented paper\n",
    );
    writeFileSync(
      path("authors.yaml"),
      "schema: manuscript-guard/authors/1\nauthors:\n  - {given: Ada, family: Example}\n",
    );
    writeFileSync(path(given.main), given.was);

    const page = new UseOfAi(new Turns(engine.client), paper);
    await page.look();
    const asked = askedOf(
      { ...begun(told(page)), by: ADA, more: true, uses: [{ ...CHAT, id: 0 }] },
      told(page),
    );
    if (!asked) throw new Error("something is missing");
    await page.declare(asked);
    const { statement } = told(page);
    expect(statement).toMatchObject({ placed_in: [], text: expect.stringContaining(CHAT.tool) });
    expect(suits(statement.written, given.format)).toBe(true);

    const { unsaved, aside } = new StandInFolder();
    const { edit, made } = editors();
    const written = new Writing(engine.client, unsaved, aside, noChecks(), edit).of(paper);
    await written.enter();
    await written.open(given.main);
    const { at } = written.state;
    at?.show({ dataset: {} } as HTMLElement, { text: "The text", offers: "" });
    const editor = made.at(-1);
    if (!at || !editor) throw new Error("no text is open");
    expect(at.format).toBe(given.format);
    const cursor = editor.text.indexOf(given.behind);
    editor.selected = [cursor, cursor];
    expect(written.holding(statement.written)).toBeNull();
    const found = at.aloneAt(statement.written);
    expect(found && at.putAlone(found)).toBe(true);
    expect(written.holding(statement.written)).toBe(given.main);
    expect(await at.save()).toBe(true);
    expect(readFileSync(path(given.main), "utf8")).toBe(given.now.replace("@@", statement.written));

    await page.look();
    expect(told(page).statement.placed_in).toEqual([given.main]);
  },
  240_000,
);
