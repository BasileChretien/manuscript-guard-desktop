// The editor in Edge, under the app's content policy, driven by the keyboard and by the browser's own
// interface for input methods.

import { setTimeout as pause } from "node:timers/promises";
import axe from "axe-core";
import { type BrowserServer, type CDPSession, chromium, type Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { aloneAt } from "../../src/write/alone.ts";
import { type Served, serveEditor } from "../support/editor-page.ts";

let served: Served;
let edge: BrowserServer;
let page: Page;
let cdp: CDPSession;
/** What went wrong in the page and was caught by nobody. */
const broken: string[] = [];

beforeAll(async () => {
  [served, edge] = await Promise.all([serveEditor(), chromium.launchServer({ channel: "msedge" })]);
  page = await (await chromium.connect(edge.wsEndpoint())).newPage();
  page.on("pageerror", (error) => broken.push(error.message));
  cdp = await page.context().newCDPSession(page);
});
afterAll(async () => {
  // Asked to close, Edge takes twenty seconds. Even so it is at times waited for without end, though it
  // has ended: what it kept then stays among the computer's temporary files.
  await Promise.race([edge?.kill(), pause(10_000)]);
  served?.close();
});

const load = async (format = "markdown") => {
  await page.goto(`${served.address}?format=${format}`);
  await page.waitForFunction(() => window.trial !== undefined);
};
beforeEach(() => load());
// On every screen the tests go through.
afterEach(async () => {
  expect(await page.evaluate(() => window.trial.refused)).toEqual([]);
  expect(broken.splice(0)).toEqual([]);
});

const box = () => page.getByRole("textbox", { name: "The text of the paper" });
const text = () => page.evaluate(() => window.trial.editor.text);
/** The text without the word that is being written, of which another program knows nothing. */
const accepted = () => page.evaluate(() => window.trial.editor.accepted);
/** What is on the screen of a short text. It is not the text while a change waits to be shown. */
const shown = () =>
  box().evaluate((element) =>
    [...element.querySelectorAll(".cm-line")].map((line) => line.textContent).join("\n"),
  );
/** What is on the screen of this text, as it is opened. */
const seenOf = async (given: string) => {
  await page.evaluate((given) => window.trial.open(given, "markdown"), given);
  return shown();
};
/** The first whole line on the screen, and how far down the text's box it is. */
const first = () =>
  box().evaluate((element) => {
    const top = (element.parentElement as HTMLElement).getBoundingClientRect().top;
    const lines = [...element.querySelectorAll(".cm-line")].map((line) => ({
      words: line.textContent,
      down: Math.round(line.getBoundingClientRect().top - top),
    }));
    return lines.find(({ down }) => down >= 0);
  });
const change = (now: string) => page.evaluate((now) => window.trial.editor.replace(now), now);
const counted = () =>
  page.evaluate(() => ({ typed: window.trial.typed, saved: window.trial.saved }));
const press = async (...keys: string[]) => {
  for (const key of keys) await page.keyboard.press(key);
};

/** Opens this text, with the cursor where `|` stands in it. */
async function open(marked: string, format: "markdown" | "latex" = "markdown", isRead = false) {
  const at = marked.indexOf("|");
  const given = marked.replace("|", "");
  await page.evaluate(([given, format, isRead]) => window.trial.open(given, format, isRead), [
    given,
    format,
    isRead,
  ] as const);
  await box().focus();
  await press("Control+Home");
  for (let moved = 0; moved < at; moved++) await press("ArrowRight");
}

/** The text with `|` where the cursor stands, found by typing one there and taking it back. */
async function marked(): Promise<string> {
  await page.keyboard.insertText("|");
  const found = await text();
  await press("Backspace");
  return found;
}

/** Writes each of these with an input method, one in the place of the one before, as it is while the
 * person chooses. Nothing is accepted yet. */
async function compose(...steps: string[]) {
  for (const step of steps) {
    const end = step.length;
    await cdp.send("Input.imeSetComposition", {
      text: step,
      selectionStart: end,
      selectionEnd: end,
    });
    await page.waitForTimeout(30);
  }
}
/** Has the browser say this of an input method, and nothing else. */
const say = (type: string) =>
  box().evaluate((element, type) => {
    element.dispatchEvent(new CompositionEvent(type, { bubbles: true }));
  }, type);
const accept = async (chosen: string) => {
  await cdp.send("Input.insertText", { text: chosen });
  await page.waitForTimeout(100);
};

describe("the text", () => {
  test("is given back as it was given", async () => {
    for (const given of [
      "",
      "no last line",
      "one\n",
      "\n\n\n",
      "two spaces at the end  \n\ttabs\t\n",
      "\ufeffa mark at the start\n",
      "a return \r in a line\r\nand one at its end\r",
      "other line ends \u2028 \u2029 \u0085 \v \f\n",
      "平均年齢は歳 e\u0301 é 👩‍⚕️ 😀\u200b\u00a0\n",
      `${"A long line. ".repeat(3000)}\n`,
    ]) {
      await page.evaluate((given) => window.trial.open(given), given);
      expect(await text()).toBe(given);
    }
    expect((await counted()).typed).toBe(0);
  });

  test("is what was typed, and the rest is untouched", async () => {
    await open("a return \r in a line\n\nOf 120|, some.\r\n");
    await page.keyboard.type(" patients");
    expect(await text()).toBe("a return \r in a line\n\nOf 120 patients, some.\r\n");
    expect((await counted()).typed).toBeGreaterThan(0);
  });

  test("takes a new line, a space and a list's mark as typed, and adds nothing", async () => {
    await open("- one|\n    two\n");
    await press("Enter");
    await page.keyboard.type("x");
    expect(await text()).toBe("- one\nx\n    two\n");
    await press("ArrowDown", "End", "Enter");
    await page.keyboard.type('"(');
    expect(await text()).toBe('- one\nx\n    two\n"(\n');
  });

  test("takes several lines that come in one piece as they come, and gives them back with one undo", async () => {
    await open("One.\n|");
    await page.keyboard.insertText("\n\nTwo.\r\nThree.");
    expect(await text()).toBe("One.\n\n\nTwo.\nThree.");
    expect(await marked()).toBe("One.\n\n\nTwo.\nThree.|");
    await press("Control+z");
    expect(await text()).toBe("One.\n");
  });

  test("takes a new line in LaTeX without the spaces the line before begins with", async () => {
    await open("\\begin{itemize}\n    \\item one|\n", "latex");
    await press("Enter");
    await page.keyboard.type("x");
    expect(await text()).toBe("\\begin{itemize}\n    \\item one\nx\n");
  });

  test("loses one character for one press", async () => {
    await open("    |four\n");
    await press("Backspace");
    expect(await text()).toBe("   four\n");
    await press("Delete");
    expect(await text()).toBe("   our\n");
  });

  test("takes what is pasted as plain text, with its lines", async () => {
    await open("before |after\n");
    await box().evaluate((element) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", "one\r\n\r\ntwo ");
      clipboardData.setData("text/html", "<p><b>one</b></p><p>two</p>");
      element.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true }));
    });
    expect(await text()).toBe("before one\n\ntwo after\n");
  });
});

/** The lines above the window are not drawn. Text that the browser draws by itself has CodeMirror read
 * all of it back, and without a repair (`scripts/codemirror-repair.ts`) it lost the end of the last line
 * that is not drawn. The cases with an input method hold that repair. What comes in one piece is put in by
 * the app, so that those cases hold this instead. */
describe("a paper longer than the window", () => {
  const paragraphs = Array.from({ length: 70 }, (_, at) => `Paragraph ${at + 1} of plain words.\n`);
  /** What would be lost is an empty line in the first, and in the second two lines would become one. */
  const papers = [
    `# One\n\n${paragraphs.join("\n")}`,
    `# One\n\n${paragraphs.map((one, at) => (at < 60 ? one : `\n${one}`)).join("")}`,
  ];
  type Place = (at: (paragraph: number) => number, length: number) => [number, number];
  const START = "at the start";
  const SCROLLED = "at the start, with the end on the screen";
  const PLACES: [string, Place][] = [
    ["at the end", (_, length) => [length, length]],
    ["on an empty line", (at) => [at(66) - 1, at(66) - 1]],
    ["among the words", (at) => [at(66) + 12, at(66) + 12]],
    ["over a paragraph and its end", (at) => [at(64), at(65)]],
    ["over some of three paragraphs", (at) => [at(64) + 5, at(66) + 12]],
    // The line of the cursor is drawn wherever it is, with others that are not on both sides.
    [SCROLLED, (at) => [at(3) - 1, at(3) - 1]],
    [START, (at) => [at(3) - 1, at(3) - 1]],
  ];
  const WAYS: [string, (what: string) => Promise<void>][] = [
    ["in one piece", (what) => page.keyboard.insertText(what)],
    [
      "from an input method",
      async (what) => {
        await compose("r", "ろ");
        await accept(what);
      },
    ],
  ];
  /** CodeMirror goes to the cursor as the browser draws next, and would take back what is scrolled
   * before that. */
  const framesPassed = () =>
    page.evaluate(
      () => new Promise((passed) => requestAnimationFrame(() => requestAnimationFrame(passed))),
    );
  const cases = PLACES.flatMap(([place, of]) =>
    WAYS.map(([way, put]) => ({ place, of, way, put })),
  );

  test.each(cases)("keeps each line where two come $way, $place", async ({ place, of, put }) => {
    for (const paper of papers) {
      const [from, to] = of((paragraph) => paper.indexOf(`Paragraph ${paragraph} `), paper.length);
      await page.evaluate((paper) => window.trial.open(paper), paper);
      await page.evaluate((to) => window.trial.editor.select(to), { from, to });
      await framesPassed();
      if (place === SCROLLED) {
        await box().evaluate((element) => {
          const scroller = element.parentElement as HTMLElement;
          scroller.scrollTop = scroller.scrollHeight;
        });
      }
      await box()
        .getByText(`Paragraph ${place === START ? 1 : 70} of`)
        .waitFor();
      await framesPassed();
      // Or the fault would not have been there to be seen.
      const undrawn = place === START ? ".cm-line + .cm-gap" : ".cm-gap + .cm-line";
      expect(await box().locator(undrawn).count()).toBeGreaterThan(0);
      await put("one\ntwo");
      await page.waitForTimeout(50);
      expect.soft(await text()).toBe(`${paper.slice(0, from)}one\ntwo${paper.slice(to)}`);
    }
  });
});

describe("what a code stands for", () => {
  const use = (mean?: string | null) => page.evaluate((mean) => window.trial.use(mean), mean);
  const named = () => page.evaluate(() => window.trial.named);
  /** Those shown as values. */
  const values = () => page.locator(".cm-value").allTextContents();
  const MEAN = "{{results.age.mean}}";

  /** Opens this text with its values shown, and the cursor where `|` stands. */
  async function openUsed(marked: string) {
    await open(marked);
    await use();
  }
  /** What a screen reader is given of the text. */
  async function heard(): Promise<string> {
    const { nodes } = await cdp.send("Accessibility.getFullAXTree");
    const words = nodes.filter((one) => one.role?.value === "StaticText");
    return words.map((one) => one.name?.value).join("");
  }

  test("is shown in its place, and the text is as it was", async () => {
    const given = `Of ${MEAN} years [@smith2020, p. 4], not {{results.none}} [@nobody].\n`;
    await open(given);
    expect(await shown()).toBe(given);
    await use();
    expect(await shown()).toBe(
      "Of 63.4 years [Smith and Ito, 2020, p. 4], not {{results.none}} [@nobody].\n",
    );
    expect(await values()).toEqual(["63.4", "Smith and Ito, 2020"]);
    expect(await text()).toBe(given);
    expect((await counted()).typed).toBe(0);
    // Another number once the analysis ran again, and the code where that is not known.
    await use("64.0");
    expect(await values()).toEqual(["64.0", "Smith and Ito, 2020"]);
    await use(null);
    expect(await shown()).toBe(given);
  });

  test("is passed with one press of an arrow, from both sides", async () => {
    await openUsed(`a|${MEAN}b\n`);
    await press("ArrowRight");
    expect(await marked()).toBe(`a${MEAN}|b\n`);
    await press("ArrowLeft");
    expect(await marked()).toBe(`a|${MEAN}b\n`);
    // Nor can it be entered to change a figure of it.
    await press("ArrowRight", "ArrowRight", "ArrowLeft");
    expect(await marked()).toBe(`a${MEAN}|b\n`);
  });

  test("is deleted whole with one press, and is back with one undo", async () => {
    for (const [key, given] of [
      ["Backspace", `a${MEAN}|b\n`],
      ["Delete", `a|${MEAN}b\n`],
    ] as const) {
      await open(given.replace("|", ""));
      await use();
      await press("Control+Home", "ArrowRight");
      if (key === "Backspace") await press("ArrowRight");
      await press(key);
      expect(await text()).toBe("ab\n");
      await press("Control+z");
      expect(await text()).toBe(`a${MEAN}b\n`);
      expect(await values()).toEqual(["63.4"]);
    }
  });

  test("is cut and put elsewhere as its code, which stands for the same there", async () => {
    await openUsed(`a|${MEAN}b\n`);
    await press("Shift+ArrowRight");
    const cut = await box().evaluate((element) => {
      const clipboardData = new DataTransfer();
      element.dispatchEvent(new ClipboardEvent("cut", { clipboardData, bubbles: true }));
      return clipboardData.getData("text/plain");
    });
    expect(cut).toBe(MEAN);
    expect(await text()).toBe("ab\n");
    await press("ArrowRight");
    await box().evaluate((element, cut) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", cut);
      element.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true }));
    }, cut);
    expect(await text()).toBe(`ab${MEAN}\n`);
    expect(await shown()).toBe("ab63.4\n");
  });

  test("is shown once the code is typed whole, and never closes over the cursor", async () => {
    await openUsed("a|b\n");
    await page.keyboard.type("{{results.age.mean}");
    expect(await values()).toEqual([]);
    await page.keyboard.type("}");
    expect(await shown()).toBe("a63.4b\n");
    // A code that is put right from the inside is shown when the cursor leaves it.
    await openUsed("a{{results.age.mea|}} b\n");
    await page.keyboard.type("n");
    expect(await values()).toEqual([]);
    expect(await marked()).toBe("a{{results.age.mean|}} b\n");
    await press("End");
    expect(await values()).toEqual(["63.4"]);
  });

  test("waits, for a citation, until the person has typed all of its key", async () => {
    await openUsed("as before [|]\n");
    await page.keyboard.type("@smith2020");
    expect(await values()).toEqual([]);
    await press("Backspace");
    expect(await text()).toBe("as before [@smith202]\n");
    // A slip at its end is put right with as many presses as it has letters.
    await page.keyboard.type("0xy");
    await press("Backspace", "Backspace");
    expect(await text()).toBe("as before [@smith2020]\n");
    expect(await values()).toEqual([]);
    await press("Backspace");
    await page.keyboard.type("0");
    await page.keyboard.type(",");
    expect(await shown()).toBe("as before [Smith and Ito, 2020,]\n");
    // Come to with the arrows, it stays shown.
    await press("ArrowLeft");
    expect(await values()).toHaveLength(1);
    // To delete what follows one that is shown is not to go on with it.
    await openUsed("[@smith2020 |]\n");
    await press("Backspace");
    expect(await text()).toBe("[@smith2020]\n");
    expect(await values()).toEqual(["Smith and Ito, 2020"]);
    // Nor is it where that was typed just now.
    await page.keyboard.type(", p");
    await press("Backspace", "Backspace", "Backspace");
    expect(await text()).toBe("[@smith2020]\n");
    expect(await values()).toEqual(["Smith and Ito, 2020"]);
    await openUsed("[|]\n");
    await page.keyboard.type("@smith2020");
    await press("ArrowRight");
    expect(await values()).toEqual(["Smith and Ito, 2020"]);
  });

  test("is said of the one the cursor is at, on either side", async () => {
    await openUsed(`a| ${MEAN} [@smith2020]\n`);
    expect(await named()).toBeNull();
    await press("ArrowRight");
    expect(await named()).toBe("results.age.mean");
    await press("ArrowRight");
    expect(await named()).toBe("results.age.mean");
    await press("ArrowRight");
    expect(await named()).toBeNull();
    await press("ArrowRight");
    expect(await named()).toBe("smith2020");
    await use(null);
    expect(await named()).toBeNull();
  });

  test("is what a press of the mouse goes to, and the cursor is beside it", async () => {
    await openUsed(`|a ${MEAN} b\n`);
    await page.locator(".cm-value").click();
    expect(await named()).toBe("results.age.mean");
    expect(await marked()).toMatch(
      /^a \|\{\{results.age.mean\}\} b|^a \{\{results.age.mean\}\}\| b/,
    );
  });

  test("is not shown in a note to a co-author, nor a citation in a listing", async () => {
    const given = `<!-- ${MEAN} -->\n\nOf \`${MEAN}\` and \`x @smith2020\` <!-- @smith2020 -->\n`;
    await open(given);
    await use();
    // The engine prints a result in a listing too.
    expect(await values()).toEqual(["63.4"]);
    expect(await shown()).toBe(given.replace(`\`${MEAN}\``, "`63.4`"));
  });

  test("is shown after a note on its line, and not in one that holds an empty line", async () => {
    await open(`<!-- check --> The mean was ${MEAN}.\n`);
    await use();
    expect(await shown()).toBe("<!-- check --> The mean was 63.4.\n");
    const given = `So <!-- was it\n\n${MEAN}? --> it is.\n`;
    await open(given);
    await use();
    expect(await shown()).toBe(given);
    // What begins a note in a listing begins none.
    await open(`Of \`<!--\` ${MEAN} \`-->\`\n`);
    await use();
    expect(await values()).toEqual(["63.4"]);
  });

  test("is shown in each paragraph of a footnote, and not in a listing there", async () => {
    const note = "[^1]: As was found\nbefore.\n\n    By [@smith2020].\n\n    And [@tanaka2021].\n";
    await open(note);
    await use();
    expect(await values()).toEqual(["Smith and Ito, 2020", "田中, 2021"]);
    for (const given of [
      "[^1]: As was found.\n\n        [@smith2020]\n",
      "As was found.\n\n    [@smith2020]\n",
      "[^1]: As was found.\n\nAnd so.\n\n    [@smith2020]\n",
    ]) {
      await open(given);
      await use();
      expect(await values(), given).toEqual([]);
    }
  });

  test("leaves the words beside it in their order, where they are read from the right", async () => {
    await open(`${MEAN} שנים 12\n`);
    await page.evaluate(() => window.trial.use());
    const isolated = await page
      .locator(".cm-value")
      .evaluate((element) => getComputedStyle(element).unicodeBidi);
    expect(isolated).toBe("isolate");
  });

  test("is said as a value by a screen reader, and breaks no rule of the page", async () => {
    await open(`Of ${MEAN}.{{method.model}} {{table.baseline}} [@smith2020]\n`);
    await use();
    expect(await heard()).toContain(
      "Of 63.4.method.model Table 1: Who took part [Smith and Ito, 2020]",
    );
    await page.evaluate(axe.source);
    const broken = await page.evaluate(() => (window as unknown as { axe: typeof axe }).axe.run());
    expect(broken.violations).toEqual([]);
  });

  test("keeps the underline of a finding that has it among its words", async () => {
    await open(`Of 120 ${MEAN} 45.\n`);
    await use();
    await page.evaluate(() => {
      const { text } = window.trial.editor;
      window.trial.editor.mark(text, [{ from: 0, to: text.length - 1, severity: "warn" }]);
    });
    expect(await page.locator(".cm-found .cm-value").allTextContents()).toEqual(["63.4"]);
    expect(await shown()).toBe("Of 120 63.4 45.\n");
  });

  test("is shown on both sides of a word that is written with an input method, exactly", async () => {
    await openUsed(`${MEAN}|${MEAN}であった。\n`);
    await compose("ｓ", "さ", "さい");
    // The analysis ran again meanwhile. What it says now waits for the word.
    await use("64.0");
    await compose("歳", "歳で");
    expect(await values()).toEqual(["63.4", "63.4"]);
    await accept("歳で");
    expect(await text()).toBe(`${MEAN}歳で${MEAN}であった。\n`);
    expect(await shown()).toBe("64.0歳で64.0であった。\n");
    await compose("k", "かn");
    await compose("");
    await page.waitForTimeout(100);
    expect(await text()).toBe(`${MEAN}歳で${MEAN}であった。\n`);
  });

  test("changes with the word beside it only once that is written", async () => {
    // The key takes the letters after it, and is then another.
    await openUsed("@smith2020| と\n");
    expect(await values()).toHaveLength(1);
    await compose("ｓ", "さい");
    expect(await values()).toHaveLength(1);
    await accept("歳");
    expect(await text()).toBe("@smith2020歳 と\n");
    expect(await values()).toEqual([]);
    // A code that is made whole by such a word, too.
    await openUsed("{{results.age.mean} |\n");
    await press("Backspace");
    await compose("}");
    await accept("}");
    expect(await text()).toBe(`${MEAN}\n`);
    expect(await values()).toEqual(["63.4"]);
  });

  test("stays a code in LaTeX", async () => {
    const given = "Of \\mg{results.age.mean} and {{results.age.mean}}.\n";
    await open(given, "latex");
    await use();
    expect(await shown()).toBe(given);
    expect(await values()).toEqual([]);
  });
});

test("what is put in the text goes over what is selected, and the person is behind it", async () => {
  for (const [marked, over, after] of [
    ["Aged |63.4 years.\n", "63.4", "Aged {{results.age.mean}}! years.\n"],
    ["Aged | years.\n", "", "Aged {{results.age.mean}}! years.\n"],
    ["|", "", "{{results.age.mean}}!"],
  ] as const) {
    await open(marked);
    for (const _letter of over) await press("Shift+ArrowRight");
    await page.evaluate(() => window.trial.use());
    const typed = await page.evaluate(() => window.trial.typed);
    const here = await page.evaluate(() => {
      const { editor } = window.trial;
      const { here } = editor;
      const [text, { from, to }] = ["{{results.age.mean}}", here];
      editor.put({ from, to, text, cursor: from + text.length });
      editor.focus();
      return here;
    });
    expect(here.text.slice(here.from, here.to)).toBe(over);
    // It is the person's, as what they type is, and it is whole.
    expect(await page.evaluate(() => window.trial.typed)).toBe(typed + 1);
    expect(await page.locator(".cm-value").allTextContents()).toEqual(["63.4"]);
    await page.keyboard.type("!");
    expect(await text()).toBe(after);
    await press("Control+z", "Control+z");
    expect(await text()).toBe(marked.replace("|", ""));
  }
  // A key with the cursor right behind it is one that was chosen, and not one that is being typed.
  await open("As before [@smith2020|].\n");
  await page.evaluate(() => window.trial.use());
  await page.evaluate(() => {
    const { editor } = window.trial;
    const { from, to } = editor.here;
    const text = "; @tanaka2021";
    editor.put({ from, to, text, cursor: from + text.length });
  });
  expect(await page.locator(".cm-value").count()).toBe(2);
  // Behind the brackets, where the person was, the sentence goes on.
  await open("As before [@smith2020]|.\n");
  await page.evaluate(() => {
    const { editor } = window.trial;
    const [at, text] = [editor.here.from, "; @tanaka2021"];
    editor.put({ from: at - 1, to: at - 1, text, cursor: at + text.length });
    editor.focus();
  });
  await page.keyboard.type("!");
  expect(await text()).toBe("As before [@smith2020; @tanaka2021]!.\n");
});

describe("words the person is led to", () => {
  const LONG = Array.from({ length: 400 }, (_, at) => `Line ${at} of the paper.`).join("\n");
  /** The words that are selected, and whether they are on the screen. */
  const led = () =>
    box().evaluate((element) => {
      const { text, from, to } = window.trial.editor.here;
      const words = text.slice(from, to);
      const lines = [...element.querySelectorAll(".cm-line")];
      const at = lines.find((one) => one.textContent === words)?.getBoundingClientRect();
      const all = (element.parentElement as HTMLElement).getBoundingClientRect();
      return { words, isSeen: !!at && at.top >= all.top && at.bottom <= all.bottom };
    });
  const select = (words: string) =>
    page.evaluate((words) => {
      const { editor } = window.trial;
      const from = editor.text.indexOf(words);
      editor.select({ from, to: from + words.length });
    }, words);

  test("are selected and on the screen, however far down they are", async () => {
    await page.evaluate((text) => window.trial.open(text), LONG);
    const words = "Line 300 of the paper.";
    await select(words);
    await page.evaluate(() => window.trial.editor.focus());
    await expect.poll(led).toEqual({ words, isSeen: true });
    expect(await page.evaluate(() => window.trial.typed)).toBe(0);
  });

  test("are on the screen once the text is on the page, where it was not", async () => {
    await page.evaluate((text) => window.trial.open(text), LONG);
    await page.evaluate(() => {
      window.trial.editor.leave();
      document.getElementById("host")?.replaceChildren();
    });
    const words = "Line 300 of the paper.";
    await select(words);
    await page.evaluate(() => {
      const host = document.getElementById("host");
      if (host) window.trial.editor.place(host);
      window.trial.editor.focus();
    });
    await expect.poll(led).toEqual({ words, isSeen: true });
  });
});

test("a change that is put while the text is off the page is there after, and Undo takes it back", async () => {
  await page.evaluate(() => {
    const { editor } = window.trial;
    editor.leave();
    document.getElementById("host")?.replaceChildren();
    const from = editor.text.indexOf("last");
    editor.put({ from, to: from + 4, text: "final", cursor: from + 5 });
    const host = document.getElementById("host");
    if (host) editor.place(host);
    editor.focus();
  });
  expect(await shown()).toContain("A final paragraph.");
  expect(await text()).toContain("A final paragraph.");
  await press("Control+z");
  expect(await text()).toContain("A last paragraph.");
  expect(await shown()).toContain("A last paragraph.");
});

describe("the list where a name is typed", () => {
  const list = () => page.getByRole("listbox", { name: "What can be put here" });
  /** What is in it, by what the reader would see. */
  const rows = () => list().getByRole("option").locator(".cm-completionLabel").allTextContents();
  const chosen = () => list().locator("[aria-selected=true] .cm-completionLabel").textContent();
  const asked = () => page.evaluate(() => window.trial.asked);
  const type = (words: string, delay = 0) => page.keyboard.type(words, { delay });
  const gone = () => list().waitFor({ state: "detached" });
  /** For as long as a list takes to come. */
  const later = () => page.waitForTimeout(400);
  const takes = (time: number) =>
    page.evaluate((time) => {
      window.trial.takes = time;
    }, time);
  const values = () => page.locator(".cm-value").allTextContents();

  test("comes after two braces, and what is chosen is a whole code, shown as its value", async () => {
    await open("Aged | years.\n");
    await page.evaluate(() => window.trial.use());
    await type("{{");
    await list().waitFor();
    expect((await rows()).slice(0, 3)).toEqual(["63.4", "61.9", "58.2"]);
    // Nothing is in the text that was not typed.
    expect(await text()).toBe("Aged {{ years.\n");
    await type("age.low");
    expect(await rows()).toEqual(["61.9"]);
    await page.waitForTimeout(100);
    await press("Enter");
    await gone();
    expect(await text()).toBe("Aged {{results.age.low}} years.\n");
    expect(await values()).toEqual(["61.9"]);
    // One undo has back what they typed.
    await press("Control+z");
    expect(await text()).toBe("Aged {{age.low years.\n");
    await press("Control+y");
    // And the person goes on after it.
    await type("!");
    expect(await text()).toBe("Aged {{results.age.low}}! years.\n");
  });

  test("comes after an at sign with the works, by their authors and their titles", async () => {
    await open("as before [|]\n");
    await page.evaluate(() => window.trial.use());
    await type("@");
    await list().waitFor();
    expect(await rows()).toEqual(["Smith and Ito, 2020", "田中, 2021", "Huang et al., 2020"]);
    await type("visits");
    expect(await rows()).toEqual(["Smith and Ito, 2020"]);
    await page.waitForTimeout(100);
    await press("Enter");
    expect(await text()).toBe("as before [@smith2020]\n");
    // It is whole, as it was chosen: it is not waited for what else could be typed.
    expect(await values()).toEqual(["Smith and Ito, 2020"]);
    await type(", p. 4");
    expect(await text()).toBe("as before [@smith2020, p. 4]\n");
    await later();
    expect(await list().count()).toBe(0);
    // A key has no space in it: whoever types one goes on with the sentence.
    await open("As |\n");
    await type("@smith2020");
    await list().waitFor();
    await type(" ");
    await gone();
  });

  test("comes however fast the braces are typed, and however long the engine takes", async () => {
    // It looks at the first brace alone, and has nothing to say of it.
    await takes(300);
    await open("|\n");
    await type("{");
    await page.waitForTimeout(200);
    await type("{");
    await list().waitFor();
    expect(await asked()).toEqual(["{", "{{"]);
    // And what was typed since is what it is held to.
    await open("|\n");
    await type("{{ro", 60);
    await page.waitForTimeout(150);
    await type("w");
    await later();
    await later();
    expect(await list().count()).toBe(0);
    expect(await text()).toBe("{{row\n");
  });

  test("is no hindrance to somebody who types the whole name", async () => {
    await open("Aged |\n");
    await type("{{results.age.mean}} years", 20);
    await press("Enter");
    await later();
    expect(await text()).toBe("Aged {{results.age.mean}} years\n\n");
    expect(await list().count()).toBe(0);
  });

  test("makes no other name of one that is typed in full", async () => {
    await open("Aged |\n");
    await page.evaluate(() => {
      window.trial.hasLonger = true;
    });
    await type("{{results.age.low");
    await list().waitFor();
    await page.waitForTimeout(100);
    await press("Enter");
    expect(await text()).toBe("Aged {{results.age.low}}\n");
    // With nothing left to write of it, Enter is a new line, as it is without the list.
    await open("As shown by |\n");
    await type("@smith2020");
    await list().waitFor();
    expect(await rows()).toHaveLength(2);
    await page.waitForTimeout(100);
    await press("Enter");
    await gone();
    expect(await text()).toBe("As shown by @smith2020\n\n");
    // The other one is there for whoever goes to it.
    await type("@smith2020");
    await list().waitFor();
    await page.waitForTimeout(100);
    await press("ArrowDown", "Enter");
    expect(await text()).toBe("As shown by @smith2020\n@smith2020a\n");
  });

  test("does not come over the text once the person is elsewhere", async () => {
    await takes(300);
    await open("|\n");
    await type("{{");
    await page.waitForTimeout(200);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await later();
    expect(await list().count()).toBe(0);
    // Back in the text, they go on with the name.
    await page.evaluate(() => window.trial.editor.focus());
    await type("a");
    await list().waitFor();
  });

  test("comes back as a slip is taken back", async () => {
    await open("|\n");
    await type("{{");
    await list().waitFor();
    await type("agex", 30);
    expect(await list().count()).toBe(0);
    await press("Backspace");
    await list().waitFor();
    expect(await rows()).toHaveLength(3);
    // While it is there, the engine is not asked for it again.
    const { length } = await asked();
    await press("Backspace", "Backspace");
    await later();
    expect((await rows()).length).toBeGreaterThan(3);
    expect(await asked()).toHaveLength(length);
  });

  test("goes with Escape, and stays away until another name is begun", async () => {
    await open("|\n");
    await type("{{");
    await list().waitFor();
    await press("Escape");
    await gone();
    await type("ress");
    await later();
    await press("Backspace");
    await later();
    expect(await list().count()).toBe(0);
    await press("Enter");
    expect(await text()).toBe("{{res\n\n");
    await type("[@");
    await list().waitFor();
    // Asked for by its key it comes back, too.
    await press("Escape");
    await gone();
    await press("Control+Space");
    await list().waitFor();
  });

  test("is passed with the arrows, and a press of the mouse takes one", async () => {
    await open("|\n");
    await type("{{");
    await list().waitFor();
    await page.waitForTimeout(100);
    await press("ArrowDown", "ArrowDown");
    expect(await chosen()).toBe("58.2");
    await press("ArrowUp");
    expect(await chosen()).toBe("61.9");
    await list().getByRole("option").filter({ hasText: "method.model" }).click();
    expect(await text()).toBe("{{method.model}}\n");
    // The person is still in the text.
    await type(" so");
    expect(await text()).toBe("{{method.model}} so\n");
  });

  test("is not there for Tab, which leaves the text", async () => {
    await open("|\n");
    await type("{{");
    await list().waitFor();
    await page.waitForTimeout(100);
    await press("Tab");
    await gone();
    expect(await text()).toBe("{{\n");
  });

  test("is asked for where a name is begun, and not at each word", async () => {
    await open("|\n");
    await type("Of all patients, most (60 %) improved; see above.");
    await later();
    expect(await asked()).toEqual([]);
    // One brace has nothing to offer, which is asked once.
    await type(" In {");
    await later();
    await type("a b", 150);
    await later();
    expect(await asked()).toHaveLength(1);
    await type("} {{re");
    await list().waitFor();
    const { length } = await asked();
    await type("sults.age");
    expect(await rows()).toHaveLength(2);
    expect(await asked()).toHaveLength(length);
    // Two words are both looked for, and only in the list that is there.
    await press("Control+Backspace");
    await open("|\n");
    await type("{{");
    await list().waitFor();
    const { length: before } = await asked();
    await type("part took");
    expect(await rows()).toHaveLength(3);
    await later();
    expect(await asked()).toHaveLength(before);
  });

  test("is searched with a word that is written with an input method, and lets it be", async () => {
    await open("前に[|]\n");
    await type("@");
    await list().waitFor();
    await compose("た", "たn", "たなか");
    await compose("田中");
    await list().waitFor();
    expect(await rows()).toEqual(["田中, 2021"]);
    expect(await text()).toBe("前に[@田中]\n");
    await accept("田中");
    expect(await text()).toBe("前に[@田中]\n");
    await page.waitForTimeout(150);
    expect(await rows()).toEqual(["田中, 2021"]);
    await press("Enter");
    expect(await text()).toBe("前に[@tanaka2021]\n");
  });

  test("waits for a word that has a space in it while it is written", async () => {
    await open("[|]\n");
    await type("@");
    await list().waitFor();
    await compose("t", "ti", "ti z");
    await later();
    await compose("ti zh");
    await later();
    await accept("田中");
    await list().waitFor();
    expect(await rows()).toEqual(["田中, 2021"]);
    // The space of a sentence ends the name, as before.
    await type(" ");
    await gone();
  });

  test("comes for such a word that is begun before the engine has answered", async () => {
    await takes(300);
    await open("前に[|]\n");
    await type("@");
    await compose("た", "たn", "たなか", "田中");
    await list().waitFor();
    expect(await rows()).toEqual(["田中, 2021"]);
    await accept("田中");
    await page.waitForTimeout(150);
    await press("Enter");
    expect(await text()).toBe("前に[@tanaka2021]\n");
  });

  test("takes one with the mouse while such a word is being written, and leaves nothing of it", async () => {
    await open("前に[|]。\n");
    await type("@");
    await list().waitFor();
    await compose("た", "田中");
    await list().getByRole("option").first().click();
    await page.waitForTimeout(150);
    expect(await text()).toBe("前に[@tanaka2021]。\n");
    await type("。");
    expect(await text()).toBe("前に[@tanaka2021。]。\n");
  });

  test("comes in the braces of LaTeX, which a choice closes once", async () => {
    await open("Aged | years.\n", "latex");
    await type("\\mg{");
    await list().waitFor();
    await type("mean");
    await page.waitForTimeout(100);
    await press("Enter");
    expect(await text()).toBe("Aged \\mg{results.age.mean} years.\n");
    // A comma in a citation is followed by another work, and one in a sentence by none.
    await open("As before \\cite{smith2020|}.\n", "latex");
    await type(",");
    await list().waitFor();
    await open("As before|.\n", "latex");
    const { length } = await asked();
    await type(", in \\textbf{all} of them, most");
    await later();
    expect(await asked()).toHaveLength(length + 1);
    // The next work of the same citation.
    await open("As before \\cite{|}.\n", "latex");
    await press("Control+Space");
    await list().waitFor();
    await page.waitForTimeout(100);
    await press("Enter");
    expect(await text()).toBe("As before \\cite{smith2020}.\n");
    await type(",");
    await list().waitFor();
  });

  test("is read by a screen reader as it is passed, and breaks no rule of the page", async () => {
    await open("|\n");
    await type("{{");
    await list().waitFor();
    await page.waitForTimeout(100);
    await press("ArrowDown");
    const read = await box().evaluate((element) => {
      const root = element.getRootNode() as ShadowRoot;
      const id = element.getAttribute("aria-activedescendant") ?? "";
      return {
        says: root.getElementById(id)?.textContent,
        of: element.getAttribute("aria-controls"),
      };
    });
    expect(read.says).toBe("61.9results.age.lowFrom a file");
    // The engine speaks English. A title is in the language of the paper.
    const spoken = (words: string) =>
      list()
        .getByText(words)
        .first()
        .evaluate((line) => [line.dataset.from, line.closest("[lang]")?.getAttribute("lang")]);
    expect(await spoken("From a file")).toEqual(["engine", "en"]);
    expect((await spoken("Who took part"))[0]).toBe("person");
    expect(await list().getByText("Who took part").first().getAttribute("lang")).toBeNull();
    expect(read.of).toBe(await list().getAttribute("id"));
    // The arrows bring each into view, down to the last.
    await press("ArrowUp", "ArrowUp");
    const last = list().getByRole("option").last();
    expect(await last.getAttribute("aria-selected")).toBe("true");
    const [around, row] = [await list().boundingBox(), await last.boundingBox()];
    if (!around || !row) throw new Error("the list is not on the screen");
    expect(row.y).toBeGreaterThanOrEqual(around.y);
    expect(row.y + row.height).toBeLessThanOrEqual(around.y + around.height + 1);
    // With so few that none has to be scrolled to: what it asks of a list that scrolls, it asks of any
    // but a combobox's, which this is not to it.
    await type("age");
    expect(await rows()).toHaveLength(3);
    await page.evaluate(axe.source);
    const broken = await page.evaluate(() => (window as unknown as { axe: typeof axe }).axe.run());
    expect(broken.violations).toEqual([]);
  });
});

describe("an input method", () => {
  test("writes Japanese between two parts of a word that is in bold, exactly", async () => {
    await open("# 結果\n\n**平均年齢は|であった。** Of 120.\n");
    await compose("ｓ", "さ", "さい", "歳");
    await accept("歳");
    expect(await text()).toBe("# 結果\n\n**平均年齢は歳であった。** Of 120.\n");
    await compose("ｋ", "かｎ", "かんｊ", "かんじ", "漢字");
    await accept("漢字");
    expect(await text()).toBe("# 結果\n\n**平均年齢は歳漢字であった。** Of 120.\n");
  });

  test("writes a mark that changes how the line looks, exactly", async () => {
    await open("|平均年齢\n");
    await compose("＃", "#");
    await accept("# ");
    expect(await text()).toBe("# 平均年齢\n");
  });

  test("leaves nothing of a Chinese word that is given up", async () => {
    await open("Of 120 |patients.\n");
    await compose("n", "ni", "ni h", "ni ha");
    await compose("");
    await page.waitForTimeout(100);
    expect(await text()).toBe("Of 120 patients.\n");
  });

  test("keeps its word while the text changes elsewhere", async () => {
    await open("The first.\n\n年齢は|であった。\n\nThe last.\n");
    await compose("ｓ", "さい");
    await change(
      (await accepted()).replace("The first.", "The very first.").replace("last", "end"),
    );
    await compose("さいで", "歳で");
    await accept("歳で");
    expect(await text()).toBe("The very first.\n\n年齢は歳でであった。\n\nThe end.\n");
    expect(await shown()).toBe(await text());
  });

  test("writes its word once when its own line changes from outside, before it or after it", async () => {
    for (const [was, is] of [
      ["120", "121"],
      ["7", "80"],
    ] as const) {
      for (const steps of [["さいで", "歳で"], []]) {
        await open("Of 120, 年齢は|であった。 Of 7.\n");
        await compose("ｓ", "さい");
        await change((await accepted()).replace(was, is));
        // Saved at this moment, the file keeps what the other person wrote.
        expect(await text()).toBe("Of 120, 年齢はさいであった。 Of 7.\n".replace(was, is));
        await compose(...steps);
        await accept("歳で");
        const now = "Of 120, 年齢は歳でであった。 Of 7.\n".replace(was, is);
        expect(await text()).toBe(now);
        expect(await shown()).toBe(now);
        expect(await marked()).toContain("年齢は歳で|であった。");
        // All that was typed is taken back, in however many steps, and nothing else.
        await press(...Array.from({ length: 10 }, () => "Control+z"));
        expect(await text()).toBe("Of 120, 年齢はであった。 Of 7.\n".replace(was, is));
      }
    }
  });

  test("writes its word whole beside what was put in the same place, and cuts none of it", async () => {
    for (const [was, word, other, chosen, now] of [
      ["Of 120 |patients.\n", "ni", "Of 120 new patients.\n", "你", "Of 120 new 你patients.\n"],
      ["Of |patients.\n", "茶", "Of old patients.\n", "お茶", "Of old お茶patients.\n"],
      ["One.\n\n|Two.\n", "ni", "One.\n\nNew.\n\nTwo.\n", "你", "One.\n\nNew.\n\n你Two.\n"],
      [
        "One.\n\n|The two.\n",
        "ni",
        "One.\n\nThe new.\n\nThe two.\n",
        "你",
        "One.\n\nThe new.\n\n你The two.\n",
      ],
      ["Of 120 |patients.\n", "ni", "Of patients.\n", "你", "Of 你patients.\n"],
      // A paragraph put after the one that is being written, where the file ends with it or not.
      ["One.|\n", "ni", "One.\n\nNew.\n", "你", "One.你\n\nNew.\n"],
      ["One.|", "ni", "One.\n\nNew.", "你", "One.你\n\nNew."],
      ["One.\n\n|", "ni", "One.\n\nNew.\n", "你", "One.\n\nNew.\n你"],
      ["One.\n\n|", "ni", "One.\n\n\n\nNew.", "你", "One.\n\n你\n\nNew."],
      // It begins with an empty line, and is still before the paragraph that is being written.
      ["One.\n\n|Two.\n", "ni", "One.\n\n\nNew.\n\nTwo.\n", "你", "One.\n\n\nNew.\n\n你Two.\n"],
      // Its line was written anew, and it stays on that one.
      ["- on|e\n- two\n", "ni", "- completely\n- two\n", "你", "- completely你\n- two\n"],
    ] as const) {
      await open(was);
      await compose(...word);
      expect(await accepted()).toBe(was.replace("|", ""));
      await change(other);
      expect(await accepted()).toBe(other);
      // What is saved at this moment has the word as far as it is written.
      expect(await text()).toBe(now.replace(chosen, [...word].at(-1) as string));
      await accept(chosen);
      expect(await text()).toBe(now);
      expect(await shown()).toBe(now);
      expect(await accepted()).toBe(now);
      expect(await marked()).toBe(now.replace(chosen, `${chosen}|`));
    }
  });

  test("has its word ended by a press outside the text, and what is put then stands behind it", async () => {
    const code = "{{statement.ai_use}}";
    for (const [was, now] of [
      ["Of |two.\n\nThree.\n", `Of ni two.\n\n${code}|\n\nThree.\n`],
      ["One.\n\n|", `One.\n\nni \n\n${code}|`],
    ] as const) {
      await open(was);
      await compose("n", "ni ");
      await page.getByRole("button", { name: "A button after the text" }).click();
      const change = aloneAt(await page.evaluate(() => window.trial.editor.here), code, "markdown");
      await page.evaluate((change) => {
        const { editor } = window.trial;
        if (change) editor.put(change);
        editor.focus();
      }, change);
      await page.waitForTimeout(100);
      expect(await text()).toBe(now.replace("|", ""));
      expect(await accepted()).toBe(now.replace("|", ""));
      expect(await marked()).toBe(now);
    }
  });

  test("writes its word whole, and leaves the rest as it was given, whatever changed beside it", async () => {
    const was = "One.\n\nThe first of two.\n\nThe second.\n";
    let at = 5;
    const next = (below: number) => {
      at = (at * 48271) % 2147483647;
      return at % below;
    };
    const put = ["new ", "The ", "\n", "\n\n", "The new one.\n\n", "\n\nThe new one.", "s"];
    for (let time = 0; time < 20; time++) {
      const place = next(was.length + 1);
      // Beside the word or near it, some letters are taken away and some are put there.
      const from = Math.max(0, Math.min(was.length, place + next(7) - 3));
      const to = Math.min(was.length, from + next(4) * next(4));
      const other = was.slice(0, from) + put[next(put.length)] + was.slice(to);
      await open(`${was.slice(0, place)}|${was.slice(place)}`);
      await compose("n", "ni");
      await change(other);
      await accept("你");
      const now = await text();
      expect(now.split("你"), `${place} ${from} ${to}`).toHaveLength(2);
      expect(now.replace("你", ""), `${place} ${from} ${to}`).toBe(other);
      expect(await shown()).toBe(now);
    }
  });

  test("has a word behind it once the next one begins, as in Korean", async () => {
    await open("|습니다. 120\n");
    await compose("하");
    await change("Before.\n\n습니다. 121\n");
    // The browser says that the one ended and the other began before anything else can happen.
    await box().evaluate((element) => {
      for (const type of ["compositionend", "compositionstart"]) {
        element.dispatchEvent(new CompositionEvent(type, { bubbles: true }));
      }
    });
    // The change waits for this one too.
    expect(await shown()).toBe("하습니다. 120\n");
    expect(await accepted()).toBe("Before.\n\n하습니다. 121\n");
    expect(await text()).toBe("Before.\n\n하습니다. 121\n");
    await change("New.\n\n하습니다. 122\n");
    expect(await text()).toBe("New.\n\n하습니다. 122\n");
  });

  test("shows a change though the browser never says that the word ended", async () => {
    await open("Of 120, 年齢は|であった。\n");
    await say("compositionstart");
    await change("Of 121, 年齢はであった。\n");
    await page.keyboard.press("x");
    await page.waitForTimeout(100);
    expect(await text()).toBe("Of 121, 年齢はxであった。\n");
    expect(await shown()).toBe("Of 121, 年齢はxであった。\n");
  });

  test("shows what changed from outside once its word is given up, however often it changed", async () => {
    await open("Of 120, 年齢は|であった。\n");
    await compose("ｓ", "さい");
    await change((await accepted()).replace("120", "121"));
    await change((await accepted()).replace("121", "125").replace("であった", "でした"));
    await compose("");
    await page.waitForTimeout(100);
    expect(await text()).toBe("Of 125, 年齢はでした。\n");
    expect(await shown()).toBe("Of 125, 年齢はでした。\n");
  });

  test("holds a change back from the moment it begins, before it wrote anything", async () => {
    await open("Of 120, 年齢は|であった。\n");
    await say("compositionstart");
    await change("Of 121, 年齢はであった。\n");
    expect(await shown()).toBe("Of 120, 年齢はであった。\n");
    expect(await text()).toBe("Of 121, 年齢はであった。\n");
    await say("compositionend");
    await page.waitForTimeout(100);
    expect(await shown()).toBe("Of 121, 年齢はであった。\n");
  });

  test("can end at the moment the editor does", async () => {
    await open("Of 120, 年齢は|であった。\n");
    await compose("ｓ", "さい");
    await change((await accepted()).replace("120", "121"));
    await box().evaluate((element) => {
      element.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
      window.trial.editor.end();
    });
    await page.waitForTimeout(100);
    expect(broken).toEqual([]);
  });

  test("takes Enter for itself, and no line is added", async () => {
    await open("年齢は|\n");
    await compose("さい", "歳");
    // What Windows sends while an input method has the keyboard.
    await cdp.send("Input.dispatchKeyEvent", {
      type: "rawKeyDown",
      windowsVirtualKeyCode: 229,
      key: "Process",
      code: "Enter",
    });
    await accept("歳");
    expect(await text()).toBe("年齢は歳\n");
  });
});

describe("the keyboard", () => {
  test("leaves the text with Tab, both ways, and puts none in it", async () => {
    await open("one|\n");
    await press("Tab");
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("after");
    await press("Shift+Tab");
    await page.keyboard.type(" two");
    expect(await text()).toBe("one two\n");
    await press("Shift+Tab");
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("before");
  });

  test("asks for the text to be saved with Ctrl+S, and the browser does nothing of its own", async () => {
    await open("one|\n");
    const taken = page.evaluate(
      () =>
        new Promise((resolve) => {
          window.addEventListener("keydown", (event) => {
            if (event.key === "s") resolve(event.defaultPrevented);
          });
        }),
    );
    await press("Control+s");
    expect(await taken).toBe(true);
    expect(await counted()).toEqual({ typed: 0, saved: 1 });
    expect(await text()).toBe("one\n");
  });

  test("cuts and copies what is selected, and nothing when nothing is", async () => {
    await open("one tw|o\n\nthree\n");
    await press("Shift+ArrowLeft", "Control+c", "ArrowRight");
    await press("Control+x", "Shift+Delete", "Control+c");
    expect(await text()).toBe("one two\n\nthree\n");
    expect((await counted()).typed).toBe(0);
    // What was copied before is still there to paste.
    await press("Control+v");
    expect(await text()).toBe("one twwo\n\nthree\n");
    await press("Shift+ArrowLeft", "Shift+ArrowLeft", "Control+x");
    expect(await text()).toBe("one to\n\nthree\n");
    await press("Control+v");
    expect(await text()).toBe("one twwo\n\nthree\n");
  });

  test("takes back what was typed, and gives it again", async () => {
    await open("one|\n");
    // In one piece: keys that are half a second apart are taken back one by one.
    await page.keyboard.insertText(" two");
    await press("Control+z");
    expect(await text()).toBe("one\n");
    await press("Control+y");
    expect(await text()).toBe("one two\n");
  });
});

describe("a text that is only read", () => {
  const GIVEN = "One **two** {{results.age.mean}}.\n\n平均年齢 three\n";
  const readOnly = (marked: string) => open(marked, "markdown", true);

  test("is as it was, whatever is typed, pasted, cut or taken back in it", async () => {
    await readOnly(GIVEN.replace("two", "t|wo"));
    await page.keyboard.type("x{{");
    await page.keyboard.insertText("one\nmore");
    await press("Enter", "Backspace", "Delete", "Control+Backspace", "Control+z", "Control+y");
    await press("Shift+ArrowRight", "Control+x");
    await box().evaluate((element) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", "pasted");
      element.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true }));
    });
    expect(await text()).toBe(GIVEN);
    expect((await counted()).typed).toBe(0);
    expect(await shown()).toBe(await seenOf(GIVEN));
  });

  test("is as it was once an input method has written in it", async () => {
    await readOnly("平均年齢|であった。\n");
    await compose("ｓ", "さ", "さい");
    await accept("歳");
    expect(await text()).toBe("平均年齢であった。\n");
    expect(await shown()).toBe("平均年齢であった。\n");
    expect((await counted()).typed).toBe(0);
  });

  test("is gone through and selected in with the keys, and a screen reader says that it is read", async () => {
    await readOnly("One |two three\n");
    await press("Control+Shift+ArrowRight");
    const here = () => page.evaluate(() => window.trial.editor.here);
    const { text: all, from, to } = await here();
    expect(all.slice(from, to).trim()).toBe("two");
    await press("Control+a");
    expect(await here()).toMatchObject({ from: 0, to: "One two three\n".length });
    await expect.poll(() => box().getAttribute("aria-readonly")).toBe("true");
    await open("One |two\n");
    expect(await box().getAttribute("aria-readonly")).toBeNull();
  });
});

describe("a change from outside", () => {
  test("is shown, and the cursor stays where it was in the words around it", async () => {
    await open("First.\n\nIn the mid|dle.\n\nLast.\n");
    const { typed } = await counted();
    await change("A line before.\n\nFirst, longer.\n\nIn the middle.\n\nLast, and\nmore.\r\n");
    expect(await text()).toBe(
      "A line before.\n\nFirst, longer.\n\nIn the middle.\n\nLast, and\nmore.\r\n",
    );
    // The person typed none of it.
    expect((await counted()).typed).toBe(typed);
    expect(await marked()).toContain("In the mid|dle.");
  });

  test("leaves the cursor with the words that follow it at the start of a line, and else with those before", async () => {
    for (const [was, now] of [
      ["First.\n\n|Second.\n", "First.\n\nNew.\n\n|Second.\n"],
      ["|First.\n", "New.\n\n|First.\n"],
      ["First.\n\n|The second.\n", "First.\n\nThe new one.\n\n|The second.\n"],
      ["First.\n\n|The second one.\n", "First.\n\nThe new one.\n\n|The second one, longer.\n"],
      [
        "The first.\n\nThe next.\n\n|The second.\n",
        "The very first.\n\nThe one after.\n\nThe new one.\n\n|The second.\n",
      ],
      ["First.\n\n|Second.\n", "First.\n\nThe |Second.\n"],
      ["First.|\n\nSecond.\n", "First.| More.\n\nSecond.\n"],
      ["First.|\n\nSecond.\n", "First.|\n\nNew.\n\nSecond.\n"],
      ["First |word.\n", "First |other word.\n"],
      // Its paragraph was cut in two, or joined to the one before.
      [
        "One.\n\nSome did not, the others did. Most were| women.\n\nLast.\n",
        "One.\n\nSome did not, the others did.\n\nMost were| women.\n\nLast.\n",
      ],
      [
        "One.\n\nThe others did.\n\nMost were| women.\n\nLast.\n",
        "One.\n\nThe others did. Most were| women.\n\nLast.\n",
      ],
      // One before it went, and one after it came.
      [
        "First.\n\nNobody left the study early.\n\nTheir mean age was 54| years.\n\nLast.\n",
        "First.\n\nTheir mean age was 55| years.\n\nWomen were half of them all.\n\nLast.\n",
      ],
      ["一。\n結果|", "一。\n結果|\n\nNew."],
    ] as const) {
      await open(was);
      await change(now.replace("|", ""));
      expect(await marked()).toBe(now);
    }
  });

  test("leaves what is selected as it is, though what was put before it begins the same", async () => {
    await open("First.\n\n|The second.\n");
    await press("Shift+End");
    await change("First.\n\nThe new one.\n\nThe second.\n");
    await page.keyboard.insertText("Mine.");
    expect(await text()).toBe("First.\n\nThe new one.\n\nMine.\n");
  });

  test("leaves the cursor of an empty line on an empty line", async () => {
    for (const [was, now] of [
      ["First.\n\n|", "First.\n\nNew.\n"],
      ["First.\n\n|\n\nLast.\n", "First.\n\nNew.\n\n\n\nLast.\n"],
      ["|\nLast.\n", "\nNew.\n\nLast.\n"],
      ["First.\n\n|", "First.\n\n\n\nNew."],
    ] as const) {
      await open(was);
      await change(now);
      const found = await marked();
      expect(found.replace("|", "")).toBe(now);
      expect(found).toMatch(/(^|\n)\|(\n|$)/);
    }
  });

  test("above the words on the screen does not move them, however the person came there", async () => {
    const lines = Array.from({ length: 300 }, (_, line) => `Line ${line}.\n`).join("");
    const ways = [
      () => press(...Array.from({ length: 12 }, () => "PageDown")),
      async () => {
        await box().hover();
        await page.mouse.wheel(0, 3000);
      },
      () => press("Control+End"),
    ];
    for (const go of ways) {
      await open(`|${lines}`);
      await go();
      await page.waitForTimeout(200);
      const before = await first();
      expect(before?.words).toMatch(/^Line [12]\d\d\.$/);
      await change(`${"A new line.\n".repeat(40)}${lines}`);
      await page.waitForTimeout(200);
      const after = await first();
      expect(after?.words).toBe(before?.words);
      expect(Math.abs((after?.down ?? 0) - (before?.down ?? 0))).toBeLessThanOrEqual(2);
    }
  });

  test("at the top of the text is seen by whoever is there", async () => {
    await open("|One.\n\nTwo.\n");
    await change("New.\n\nOne.\n\nTwo.\n");
    await page.waitForTimeout(100);
    expect((await first())?.words).toBe("New.");
  });

  test("is not undone with what the person typed", async () => {
    await open("First.\n\nSecond|.\n");
    await page.keyboard.insertText(" thing");
    await change("First, by a co-author.\n\nSecond thing.\n");
    await press("Control+z");
    expect(await text()).toBe("First, by a co-author.\n\nSecond.\n");
    await press("Control+z", "Control+z");
    expect(await text()).toBe("First, by a co-author.\n\nSecond.\n");
  });

  test("can be another text altogether, and a long one, at once", async () => {
    const paragraph = (word: string) => `${`${word} `.repeat(100)}\n\n`;
    const [one, other] = ["alpha", "omega"].map((word) => paragraph(word).repeat(100)) as [
      string,
      string,
    ];
    await open(`|${one}`);
    const took = await page.evaluate((now) => {
      const start = performance.now();
      window.trial.editor.replace(now);
      return performance.now() - start;
    }, other);
    expect(await text()).toBe(other);
    expect(took).toBeLessThan(1000);
  });
});

describe("what is seen and heard", () => {
  test("a screen reader is given a named box of several lines, with the words around the cursor", async () => {
    await open(`${"A line.\n".repeat(2000)}`);
    await press("Control+End");
    await page.keyboard.type("The last words.");
    const { nodes } = await cdp.send("Accessibility.getFullAXTree");
    const found = nodes.find((node) => node.role?.value === "textbox" && !node.ignored);
    expect(found?.name?.value).toBe("The text of the paper");
    expect(found?.properties?.find((one) => one.name === "multiline")?.value.value).toBe(true);
    const words = nodes.filter((node) => node.role?.value === "StaticText" && !node.ignored);
    expect(words.map((node) => node.name?.value).join("\n")).toContain("The last words.");
  });

  test("everyone can read it, in light and in dark, in Markdown and in LaTeX", async () => {
    for (const format of ["markdown", "latex"]) {
      await load(format);
      await page.evaluate(axe.source);
      await box().focus();
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        const { violations } = (await page.evaluate("axe.run()")) as axe.AxeResults;
        const said = violations.map((one) => [one.id, one.nodes.map((node) => node.html)]);
        expect(said, `${format}, in ${colorScheme}`).toEqual([]);
      }
    }
  });

  /** How the words that hold this text look. */
  const look = (words: string) =>
    box()
      .getByText(words, { exact: true })
      .first()
      .evaluate((element) => {
        const { fontWeight, fontStyle, color } = getComputedStyle(element);
        return { bold: Number(fontWeight) >= 600, slanted: fontStyle === "italic", color };
      });

  test("headings, stress and commands stand out from the words", async () => {
    await open("# A heading\n\nPlain words\n\n**bold** and *slanted*\n");
    const plain = await look("Plain words");
    expect(plain).toMatchObject({ bold: false, slanted: false });
    expect(await look("A heading")).toMatchObject({ bold: true });
    expect(await look("bold")).toMatchObject({ bold: true });
    expect(await look("slanted")).toMatchObject({ slanted: true });
    await open("Plain words\n\\section{Results}\n% a note\n", "latex");
    expect((await look("\\section")).color).not.toBe(plain.color);
    expect((await look("% a note")).color).not.toBe(plain.color);
  });

  test("a long line is folded, and a long text scrolls in its place", async () => {
    await open(`${"A long line. ".repeat(300)}\n${"A line.\n".repeat(300)}`);
    const { wide, high } = await box().evaluate((element) => {
      const scroller = element.parentElement as HTMLElement;
      return {
        wide: scroller.scrollWidth <= scroller.clientWidth,
        high: [scroller.scrollHeight > scroller.clientHeight, scroller.clientHeight <= 320],
      };
    });
    expect(wide).toBe(true);
    expect(high).toEqual([true, true]);
  });

  test("taken off the page and put back, it is where it was, with what can be undone", async () => {
    const lines = Array.from({ length: 300 }, (_, line) => `Line ${line}.\n`).join("");
    await open(`|${lines}`);
    await press(...Array.from({ length: 12 }, () => "PageDown"));
    await page.keyboard.insertText("Typed. ");
    await page.waitForTimeout(200);
    const [before, typed] = [await first(), await text()];
    expect(before?.words).toMatch(/^(Typed\. )?Line [12]\d\d\.$/);
    // What somebody else puts above the words while it is away does not move them either.
    for (const above of ["", "A new line.\n".repeat(40)]) {
      await page.evaluate(() => window.trial.editor.leave());
      expect(await box().count()).toBe(0);
      // To leave twice is to leave once.
      await page.evaluate(() => window.trial.editor.leave());
      await change(above + typed);
      await page.waitForTimeout(100);
      await page.evaluate(() =>
        window.trial.editor.place(document.getElementById("host") as HTMLElement),
      );
      await page.waitForTimeout(300);
      const after = await first();
      expect(after?.words).toBe(before?.words);
      expect(Math.abs((after?.down ?? 0) - (before?.down ?? 0))).toBeLessThanOrEqual(2);
    }
    await page.evaluate(() => window.trial.editor.focus());
    await press("Control+z");
    expect(await text()).toBe("A new line.\n".repeat(40) + lines);
  });

  test("once it is ended nothing of it is left on the page", async () => {
    await page.evaluate(() => window.trial.editor.end());
    expect(await page.evaluate(() => document.getElementById("host")?.childNodes.length)).toBe(0);
  });
});

describe("the findings", () => {
  const find = () => page.evaluate(() => window.trial.find());
  /** The words that are underlined, and how. */
  const underlined = () =>
    box().evaluate((element) =>
      [...element.querySelectorAll(".cm-found")].map((one) => {
        const { textDecorationLine, textDecorationStyle } = getComputedStyle(one);
        return `${one.textContent}: ${textDecorationLine} ${textDecorationStyle}`;
      }),
    );
  const at = () =>
    page.evaluate(() => {
      const { at, editor } = window.trial;
      return at && editor.text.slice(at.from, at.to);
    });
  const next = (back = false) =>
    page.evaluate((back) => {
      const { editor } = window.trial;
      const mark = editor.next(back);
      return mark && editor.text.slice(mark.from, mark.to);
    }, back);

  test("are underlined, each grade in its own way", async () => {
    await open("|Of 120 patients, 45 improved in 2019.\n");
    await find();
    expect(await underlined()).toEqual([
      "120: underline wavy",
      "45: underline solid",
      "2019: underline dotted",
    ]);
    expect((await counted()).typed).toBe(0);
  });

  test("move with their words, and take in nothing that is typed beside them", async () => {
    await open("Of 120| patients.\n");
    await find();
    await page.keyboard.type("0");
    expect(await underlined()).toEqual(["120: underline wavy"]);
    await press("Control+Home");
    await page.keyboard.type("New. ");
    await change("Theirs.\n\nNew. Of 1200 patients.\n");
    expect(await underlined()).toEqual(["120: underline wavy"]);
    await find();
    expect(await underlined()).toEqual(["1200: underline wavy"]);
  });

  test("found in the text of a moment ago stand where their words are now", async () => {
    await open("|Of 120 patients.\n");
    await page.evaluate(() => {
      const { editor } = window.trial;
      const marks = [{ from: 3, to: 6, severity: "warn" as const }];
      editor.replace("More. Of 120 patients.\n");
      editor.mark("Of 120 patients.\n", marks);
    });
    expect(await underlined()).toEqual(["120: underline solid"]);
  });

  test("that come while a word is written with an input method leave it whole, and are shown after", async () => {
    await open("Of 120 patients. 年齢は|であった。 In 2019.\n");
    await find();
    // At each step, as when the checks answer all the time.
    for (const step of ["ｓ", "さ", "さい", "さい4", "歳45"]) {
      await compose(step);
      await find();
      await page.waitForTimeout(30);
    }
    // Its own number waits until the person has chosen the word.
    expect(await underlined()).toEqual(["120: underline wavy", "2019: underline solid"]);
    await accept("歳45");
    const now = "Of 120 patients. 年齢は歳45であった。 In 2019.\n";
    expect(await text()).toBe(now);
    expect(await shown()).toBe(now);
    expect(await underlined()).toEqual([
      "120: underline wavy",
      "45: underline solid",
      "2019: underline dotted",
    ]);
    // In the words of one, and at its end.
    await open("平均は12|34歳。\n");
    await find();
    for (const step of ["ｓ", "さい"]) {
      await compose(step);
      await find();
    }
    await accept("才");
    expect(await text()).toBe("平均は12才34歳。\n");
    expect(await shown()).toBe("平均は12才34歳。\n");
    expect(await marked()).toBe("平均は12才|34歳。\n");
  });

  // So the two tests of an input method would notice an editor that did.
  test("break a word when the line is drawn again at each of them", async () => {
    await open("Of 120 patients. 年齢は|であった。\n");
    for (const step of ["ｓ", "さ", "さい"]) {
      await compose(step);
      await box().evaluate((element) => {
        const line = element.querySelector(".cm-line");
        line?.replaceChildren(...[...line.childNodes].map((one) => one.cloneNode(true)));
      });
      await page.waitForTimeout(30);
    }
    await accept("歳");
    expect(await text()).not.toBe("Of 120 patients. 年齢は歳であった。\n");
  });

  test("are gone to one after the other, from where the cursor is, and round again", async () => {
    await open("Of 120 pa|tients, 45 improved in 2019.\n");
    expect(await next()).toBeNull();
    await find();
    expect([await next(), await next(), await next(), await next()]).toEqual([
      "45",
      "2019",
      "120",
      "45",
    ]);
    expect(await marked()).toBe("Of 120 patients, |45 improved in 2019.\n");
    expect([await next(true), await next(true)]).toEqual(["120", "2019"]);
    // What is found again a moment later is no other finding.
    await find();
    expect(await next()).toBe("120");
    await press("End");
    expect(await next(true)).toBe("2019");
  });

  test("two at one place are gone to in turn", async () => {
    await open("|Of 120 patients in 2019.\n");
    await page.evaluate(() => {
      const { editor } = window.trial;
      const marks = [
        { from: 0, to: 24, severity: "info" as const },
        { from: 3, to: 6, severity: "fail" as const },
        { from: 3, to: 15, severity: "warn" as const },
      ];
      editor.mark(editor.text, marks);
    });
    const words = [];
    for (let time = 0; time < 4; time++) words.push(await next());
    expect(words).toEqual([
      "Of 120 patients in 2019.",
      "120",
      "120 patients",
      "Of 120 patients in 2019.",
    ]);
    expect([await next(true), await next(true)]).toEqual(["120 patients", "120"]);
  });

  test("say which one the cursor is at, the one with the fewest words first", async () => {
    await open("|Of 120 patients in 2019.\n");
    await find();
    expect(await at()).toBeNull();
    await press("ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight");
    expect(await at()).toBe("120");
    await press("End");
    expect(await at()).toBeNull();
  });

  test("a place far down is brought into view", async () => {
    await open(`|${"A line of the text.\n\n".repeat(200)}Of 120 patients.\n`);
    await find();
    expect(await next()).toBe("120");
    await expect.poll(underlined).toEqual(["120: underline wavy"]);
    // It can be drawn before the text has come to rest at it.
    const inView = () =>
      box().evaluate((element) => {
        const found = element.querySelector(".cm-found")?.getBoundingClientRect();
        const box = element.parentElement?.getBoundingClientRect();
        return found && box && found.top > box.top && found.bottom < box.bottom;
      });
    await expect.poll(inView).toBe(true);
  });
});

describe("words that are read somewhere else", () => {
  const select = (words: string) =>
    page.evaluate((words) => {
      const { editor } = window.trial;
      const from = editor.text.indexOf(words);
      editor.select({ from, to: from + words.length });
    }, words);
  const selected = () =>
    box().evaluate((element) =>
      (element.getRootNode() as unknown as Document).getSelection()?.toString(),
    );

  /** Whether the line that begins with "We counted" is on the screen. */
  const inView = () =>
    box().evaluate((element) => {
      const last = [...element.querySelectorAll(".cm-line")].find((line) =>
        line.textContent?.startsWith("We counted"),
      );
      const [words, seen] = [last, element.parentElement].map((one) =>
        one?.getBoundingClientRect(),
      );
      return words && seen && words.top > seen.top && words.bottom < seen.bottom;
    });

  test("are selected and brought into view, and the person goes on from there", async () => {
    await open(`|${"A line of the text.\n\n".repeat(200)}We counted twice.\n`);
    // The person comes from a button beside the text.
    await box().blur();
    await select("We counted twice.");
    await expect.poll(selected).toBe("We counted twice.");
    await expect.poll(inView).toBe(true);
    expect((await counted()).typed).toBe(0);
    await page.keyboard.type("We asked");
    expect((await text()).endsWith("A line of the text.\n\nWe asked\n")).toBe(true);
  });

  test("that were taken out lead to where they stood, and the person goes on from there", async () => {
    await open(`|${"A line of the text.\n\n".repeat(200)}We counted. Then we asked.\n`);
    await box().blur();
    await page.evaluate(() => {
      const { editor } = window.trial;
      const at = editor.text.indexOf(" Then we");
      editor.select({ from: at, to: at });
    });
    await expect.poll(inView).toBe(true);
    await page.keyboard.type(" Twice.");
    expect((await text()).endsWith("We counted. Twice. Then we asked.\n")).toBe(true);
  });

  test("are selected with a value among them, whole", async () => {
    await open("|The mean was {{results.age.mean}} years.\n");
    await page.evaluate(() => window.trial.use());
    await select("was {{results.age.mean}} years");
    await page.keyboard.type("is");
    expect(await text()).toBe("The mean is.\n");
  });
});
