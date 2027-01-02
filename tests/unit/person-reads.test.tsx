import "vscode-jsonrpc/node";
import { cleanup, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, test } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { StandInStore } from "../support/letters.ts";
import { opened, words } from "../support/panel-page.tsx";
import { AGED, COUNTED, StandInPaper } from "../support/panel-readings.ts";
import { digest, TOLD } from "../support/panel-rounds.ts";
import { OUTSIDER, PANEL } from "../support/panel-who.ts";
import { USABLE } from "../support/usable.ts";
import { editors, MAIN, MORE, refused } from "../support/writing.ts";

const NAME = "門外漢";
const PRINTED = "They were 63.4 years old [@smith2020].";

/** The page, with who reads on it, and what a person does there. */
async function page() {
  const texts = new StandInPaper();
  const { edit, made } = editors();
  const store = new StandInStore();
  const parts = { reading: { text: texts.asks, edit, store } };
  const one = await opened(undefined, undefined, parts);
  const answer = (json: object | null, exit = 0) =>
    one.answers({ result: { exit, line: [], json } });
  await one.names();
  await one.press(words("who.show"));
  await answer(PANEL);
  /** The engine has said what the paper is, and what its results are. */
  const shows = async (told: object = TOLD) => {
    await answer(told);
    await answer({ results: USABLE.results });
    await answer({ references: USABLE.works });
  };
  const comes = () => one.press(words("who.read_as_for", { reviewer: NAME }));
  const opens = async () => {
    await comes();
    await shows();
  };
  /** They select these words in the file that is on the screen. */
  const selects = (says: string) => {
    const editor = made.findLast((each) => each.host !== null);
    const from = editor?.text.indexOf(says) ?? -1;
    if (!editor || from < 0) throw new Error(`no ${says}`);
    editor.select({ from, to: from + says.length });
  };
  const adds = async (says: string) => {
    selects(says);
    await one.press(words("reading.add_selected"));
  };
  const says = async (at: number, severity: string, text: string) => {
    const its = point(at);
    await one.user.click(its.getByRole("radio", { name: words(`wrote.severity.${severity}`) }));
    await one.user.type(its.getByLabelText(words("reading.point.words")), text);
  };
  const verdict = (which: string) =>
    one.user.click(screen.getByRole("radio", { name: words(`wrote.verdicts.${which}`) }));
  /** A whole reading, about these words. */
  const reads = async (about = COUNTED) => {
    await opens();
    await one.user.type(screen.getByLabelText(words("reading.who")), "Li Wei");
    await adds(about);
    await says(1, "major", "Who counted?");
    await verdict("minor-revision");
  };
  return { ...one, texts, made, store, answer, shows, comes, opens, selects, adds, verdict, reads };
}

const point = (at: number) => {
  const title = screen.getByRole("heading", { name: words("reading.point.name", { place: at }) });
  const one = title.closest("li");
  if (!one) throw new Error(`no point ${at}`);
  return within(one);
};
const button = (key: string, given = {}) => screen.getByRole("button", { name: words(key, given) });

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage("en");
});

test("a person reads the paper as a reviewer, whose words are there, and goes back", async () => {
  const one = await page();
  await one.comes();
  const title = words("reading.title", { reviewer: NAME });
  expect(screen.getByRole("heading", { name: title })).toHaveFocus();
  expect(screen.getByText(OUTSIDER.remit)).toBeVisible();
  expect(screen.getByText(words("reading.opening"))).toBeVisible();
  await one.shows();
  expect(screen.getByRole("heading", { name: MAIN })).toBeVisible();
  expect(one.made[0]?.host).toHaveTextContent("We counted 412 reports");
  await one.press(MORE);
  expect(screen.getByRole("heading", { name: MORE })).toBeVisible();
  expect(one.made[0]?.host).toBeNull();
  await one.press(words("reading.back"));
  expect(screen.getByRole("heading", { name: words("menu.panel") })).toHaveFocus();
  expect(button("who.read_as_for", { reviewer: NAME })).toBeVisible();
});

test("while the numbers are looked up it says so, and where they cannot be had, that too", async () => {
  const one = await page();
  await one.comes();
  await one.answer(TOLD);
  expect(screen.getByRole("heading", { name: MAIN })).toBeVisible();
  expect(screen.getByText(words("reading.names_come"))).toBeVisible();
  await one.answer(null, 2);
  await one.answer(null, 2);
  expect(screen.queryByText(words("reading.names_come"))).toBeNull();
  expect(screen.getByText(words("reading.names"))).toBeVisible();
});

describe("a point", () => {
  test("is about the words that are selected, and the person goes on in it", async () => {
    const one = await page();
    await one.opens();
    await one.press(words("reading.add_selected"));
    expect(screen.getByText(words("reading.nothing"))).toBeVisible();
    await one.adds(AGED);
    expect(screen.queryByText(words("reading.nothing"))).toBeNull();
    expect(point(1).getByText(PRINTED)).toBeVisible();
    expect(document.activeElement).toBe(point(1).getAllByRole("radio")[0]);
  });

  test("is shown in the text it is of, whatever file is on the screen", async () => {
    const one = await page();
    await one.opens();
    await one.adds(COUNTED);
    await one.press(MORE);
    await one.press(words("reading.point.show_for", { place: 1 }));
    expect(screen.getByRole("heading", { name: MAIN })).toBeVisible();
    const { here } = one.made[0] ?? {};
    expect(here?.text.slice(here.from, here.to)).toBe(COUNTED);
  });

  test("is given other words, or taken out once the person is sure", async () => {
    const one = await page();
    await one.opens();
    await one.press(words("reading.add_whole"));
    expect(point(1).queryByRole("button", { name: /^Show in the text/ })).toBeNull();
    await one.press(words("reading.point.instead_for", { place: 1 }));
    expect(point(1).getByText(words("reading.nothing"))).toBeVisible();
    one.selects(COUNTED);
    await one.press(words("reading.point.instead_for", { place: 1 }));
    expect(point(1).getByText(COUNTED)).toBeVisible();
    await one.user.type(point(1).getByLabelText(words("reading.point.words")), "Who?");
    await one.press(words("reading.point.out_for", { place: 1 }));
    expect(point(1).getByText(words("reading.point.out_says"))).toBeVisible();
    await one.press(words("reading.point.out_yes"));
    expect(screen.queryByRole("heading", { name: /^Point/ })).toBeNull();
    expect(screen.getByRole("heading", { name: words("reading.points") })).toHaveFocus();
  });
});

describe("a reading that is finished", () => {
  test("lacks what it lacks: the first is where the person is taken", async () => {
    const one = await page();
    await one.opens();
    await one.adds(COUNTED);
    await one.press(words("reading.finish"));
    expect(screen.getByText(words("reading.missing"))).toBeVisible();
    expect(screen.getByLabelText(words("reading.who"))).toHaveFocus();
    // The name, how serious the point is, what it says, and the verdict.
    expect(screen.getAllByText(words("wrong.missing"))).toHaveLength(4);
    expect(one.texts.finished).toEqual([]);
  });

  test("is filed on a second yes, and the panel's page says so", async () => {
    const one = await page();
    await one.reads();
    await one.press(words("reading.finish"));
    const asks = within(await screen.findByRole("group", { name: words("reading.ask.title") }));
    expect(asks.getByText(words("reading.ask.found"))).toBeVisible();
    expect(asks.getByText("Li Wei")).toBeVisible();
    expect(screen.getByRole("group", { name: words("reading.ask.title") })).toHaveFocus();
    expect(one.texts.finished.map(({ look }) => look)).toEqual([true]);
    await one.press(words("reading.ask.yes"));
    const file = await screen.findByText("review/round-2/reviewer-2.yaml");
    expect(file.closest(".filed")).toHaveFocus();
    expect(one.texts.finished.map(({ look }) => look)).toEqual([true, false]);
    // It is said once.
    await one.answer(TOLD);
    await one.answer(PANEL);
    await one.press(words("who.read_as_for", { reviewer: NAME }));
    await one.press(words("reading.back"));
    expect(screen.queryByText("review/round-2/reviewer-2.yaml")).toBeNull();
  });

  test("is not filed when the person goes on reading", async () => {
    const one = await page();
    await one.reads();
    await one.press(words("reading.finish"));
    await one.press(words("reading.ask.no"));
    expect(screen.queryByRole("group", { name: words("reading.ask.title") })).toBeNull();
    expect(button("reading.finish")).toHaveFocus();
    expect(one.texts.finished).toHaveLength(1);
  });

  test("says of each point whose words were not found what that is", async () => {
    const one = await page();
    await one.reads();
    await one.adds(AGED);
    await one.press(words("reading.finish"));
    expect(one.texts.finished).toEqual([]);
    await one.user.click(point(2).getByRole("radio", { name: words("wrote.severity.minor") }));
    await one.user.type(point(2).getByLabelText(words("reading.point.words")), "Whose?");
    one.texts.quotes = [
      { quote: "too-short", words: 2 },
      { quote: "not-found", words: null },
    ];
    await one.press(words("reading.finish"));
    const short = words("reading.ask.too_short", { place: 1, count: 2 });
    expect(await screen.findByText(short)).toBeVisible();
    expect(screen.getByText(words("reading.ask.not_found", { place: 2 }))).toBeVisible();
    expect(screen.queryByText(words("reading.ask.found"))).toBeNull();
    // Of a paper that could not be printed, it is not said that words are not in it.
    one.texts.notPrinted = "pandoc is not installed";
    await one.press(words("reading.finish"));
    expect(await screen.findByText(words("reading.ask.not_known", { place: 2 }))).toBeVisible();
    expect(screen.getByText("pandoc is not installed")).toBeVisible();
    expect(screen.queryByText(words("reading.ask.not_found", { place: 2 }))).toBeNull();
  });

  test("of a paper that changed is shown it as it is now, and says that they have read it", async () => {
    const one = await page();
    await one.reads();
    one.texts.instead.set("reading/finish", refused(-32003, "changed"));
    await one.press(words("reading.finish"));
    one.texts.files.set(MAIN, `# Methods\n\n${AGED}\n`);
    await one.press(words("reading.show_now"));
    await one.shows({ ...TOLD, manuscript_sha256: digest("e") });
    expect(screen.getByText(words("reading.changed"))).toBeVisible();
    expect(point(1).getByText(words("reading.point.gone"))).toBeVisible();
    expect(point(1).queryByRole("button", { name: /^Show in the text/ })).toBeNull();
    expect(button("reading.finish")).toHaveAttribute("aria-disabled", "true");
    await one.press(words("reading.changed_yes"));
    expect(screen.queryByText(words("reading.changed"))).toBeNull();
    await one.press(words("reading.finish"));
    expect(one.texts.finished.at(-1)?.reading.manuscript_sha256).toBe(digest("e"));
  });

  test.each([
    ["held", refused(-32004, "Another program has it."), "Another program has it."],
    ["refused", refused(-32602, "reading/finish: It is filed once."), "It is filed once."],
    ["looked", { kind: "lost" } as const, "The engine stopped."],
  ])("and is not filed says why: %s", async (key, answer, why) => {
    const one = await page();
    await one.reads();
    one.texts.instead.set("reading/finish", answer);
    await one.press(words("reading.finish"));
    const alert = (await screen.findByText(new RegExp(why))).closest('[role="alert"]');
    expect(alert).toHaveTextContent(words(`reading.not_filed.${key}`));
    expect(point(1).getByLabelText(words("reading.point.words"))).toHaveValue("Who counted?");
  });

  test("whose end is not known is not said to be filed or not", async () => {
    const one = await page();
    await one.reads();
    await one.press(words("reading.finish"));
    await screen.findByRole("group", { name: words("reading.ask.title") });
    one.texts.instead.set("reading/finish", { kind: "lost" });
    await one.press(words("reading.ask.yes"));
    expect(await screen.findByText(/cannot tell whether your reading was filed/)).toBeVisible();
  });
});

test("a paper that cannot be shown says why, and is asked for again", async () => {
  const one = await page();
  await one.comes();
  await one.answer(null, 2);
  expect(screen.getByText(words("reading.not_shown"))).toBeVisible();
  await one.press(words("reading.again"));
  await one.shows();
  expect(screen.getByRole("heading", { name: MAIN })).toBeVisible();
});

test("what was typed is there once the person comes back, and what cannot be kept is said", async () => {
  const one = await page();
  await one.reads();
  one.store.says = "The disk is full.";
  await one.user.type(screen.getByLabelText(words("reading.summary")), "It is short.");
  expect(await screen.findByText("The disk is full.", {}, { timeout: 4000 })).toBeVisible();
  expect(screen.getByText(/could not be kept/)).toBeVisible();
  await one.press(words("reading.back"));
  // Who reads is read again: it can have changed meanwhile.
  await one.answer(PANEL);
  expect(screen.getByText(words("who.begun", { count: 1 }))).toBeVisible();
  await one.press(words("who.go_on_for", { reviewer: NAME }));
  await one.shows();
  expect(point(1).getByLabelText(words("reading.point.words"))).toHaveValue("Who counted?");
  expect(screen.getByLabelText(words("reading.who"))).toHaveValue("Li Wei");
});

test("every word of it is in the catalogue, and a screen reader can go through it", async () => {
  const one = await page();
  await one.reads();
  await one.press(words("reading.finish"));
  await screen.findByRole("group", { name: words("reading.ask.title") });
  const { violations } = await axe.run(document.body, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toEqual([]);
  await i18n.changeLanguage(INVENTED);
  await screen.findByRole("group", { name: words("reading.ask.title") });
  expect(notTranslated(document.body)).toEqual([]);
});

test("a person who looks elsewhere in the app comes back to their reading", async () => {
  const one = await page();
  await one.opens();
  await one.adds(COUNTED);
  await one.press(words("menu.settings"));
  expect(screen.queryByRole("heading", { name: MAIN })).toBeNull();
  await one.press(words("menu.panel"));
  expect(screen.getByRole("heading", { name: MAIN })).toBeVisible();
  expect(point(1).getByText(COUNTED)).toBeVisible();
});
