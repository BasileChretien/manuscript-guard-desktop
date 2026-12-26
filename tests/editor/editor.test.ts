// The editor in Edge, under the app's content policy, driven by the keyboard and by the browser's own
// interface for input methods.

import axe from "axe-core";
import { type BrowserServer, type CDPSession, chromium, type Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vitest";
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
  // Asked to close, Edge takes twenty seconds.
  await edge?.kill();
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
/** What is on the screen of a short text. It is not the text while a change waits to be shown. */
const shown = () =>
  box().evaluate((element) =>
    [...element.querySelectorAll(".cm-line")].map((line) => line.textContent).join("\n"),
  );
const change = (now: string) => page.evaluate((now) => window.trial.editor.replace(now), now);
const counted = () =>
  page.evaluate(() => ({ typed: window.trial.typed, saved: window.trial.saved }));
const press = async (...keys: string[]) => {
  for (const key of keys) await page.keyboard.press(key);
};

/** Opens this text, with the cursor where `|` stands in it. */
async function open(marked: string, format: "markdown" | "latex" = "markdown") {
  const at = marked.indexOf("|");
  const given = marked.replace("|", "");
  await page.evaluate(([given, format]) => window.trial.open(given, format), [
    given,
    format,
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
    await page.evaluate(() => {
      const { editor } = window.trial;
      editor.replace(editor.text.replace("The first.", "The very first.").replace("last", "end"));
    });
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
        await change((await text()).replace(was, is));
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

  test("shows what changed from outside once its word is given up, however often it changed", async () => {
    await open("Of 120, 年齢は|であった。\n");
    await compose("ｓ", "さい");
    await change((await text()).replace("120", "121"));
    await change((await text()).replace("121", "125").replace("であった", "でした"));
    await compose("");
    await page.waitForTimeout(100);
    expect(await text()).toBe("Of 125, 年齢はでした。\n");
    expect(await shown()).toBe("Of 125, 年齢はでした。\n");
  });

  test("holds a change back from the moment it begins, before it wrote anything", async () => {
    await open("Of 120, 年齢は|であった。\n");
    const say = (type: string) =>
      box().evaluate((element, type) => {
        element.dispatchEvent(new CompositionEvent(type, { bubbles: true }));
      }, type);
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
    await change((await text()).replace("120", "121"));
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
      ["First.\n\n|Second.\n", "First.\n\nThe |Second.\n"],
      ["First.|\n\nSecond.\n", "First.| More.\n\nSecond.\n"],
      ["First.|\n\nSecond.\n", "First.|\n\nNew.\n\nSecond.\n"],
      ["First |word.\n", "First |other word.\n"],
    ] as const) {
      await open(was);
      await change(now.replace("|", ""));
      expect(await marked()).toBe(now);
    }
  });

  test("leaves the cursor of an empty line on an empty line", async () => {
    for (const [was, now] of [
      ["First.\n\n|", "First.\n\nNew.\n|"],
      ["First.\n\n|\n\nLast.\n", "First.\n\nNew.\n\n|\n\nLast.\n"],
      ["|\nLast.\n", "\nNew.\n|\nLast.\n"],
      ["First.\n\n|", "First.\n\n|\n\nNew."],
    ] as const) {
      await open(was);
      await change(now.replace("|", ""));
      expect(await marked()).toBe(now);
    }
  });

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

  test("once it is ended nothing of it is left on the page", async () => {
    await page.evaluate(() => window.trial.editor.end());
    expect(await page.evaluate(() => document.getElementById("host")?.childNodes.length)).toBe(0);
  });
});
