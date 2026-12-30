// The changes that the assistant proposes, as the person is shown them and answers them.

import "vscode-jsonrpc/node";
import { act, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, test } from "vitest";
import type { Talked } from "../../src/engine/client.ts";
import { i18n } from "../../src/i18n/index.ts";
import { ASSISTANT, asks, ended, settled } from "../support/assistant.ts";
import { FOLDER, opened, words } from "../support/assistant-page.tsx";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { ASK, NOTHING, PROPOSAL, proposes, TWO, WARNING, warned } from "../support/proposed.ts";
import {
  CAPABLE,
  file as fileButton,
  opened as projectOpened,
  writing as writingOpened,
} from "../support/write-page.tsx";
import { MAIN, MORE, ROOT } from "../support/writing.ts";

const TAKEN = { file: PROPOSAL.file, text: "after", digest: "2", taken: "as proposed" };
const refused = (code: number, data: unknown = null): Talked => ({
  ...{ kind: "refused", code, said: "the engine says why", data },
});
const say = (key: string, given = {}) => words(`proposed.${key}`, given);
const page = () => document.body.textContent ?? "";
const button = (name: string) => screen.queryByRole("button", { name });
/** The first of those with this name. */
const first = (name: string) => screen.getAllByRole("button", { name })[0] as HTMLElement;
const change = () => document.querySelector<HTMLElement>("article.change");
const chips = () => [...document.querySelectorAll(".use .chip")].map((one) => one.textContent);
const told = () => document.querySelector(".proposed .answered p")?.textContent ?? "";
/** What a side of the change shows, without what only a screen reader hears. */
const side = (tag: "del" | "ins") =>
  [...document.querySelectorAll(`.changed ${tag} [data-from]`)].map((one) => one.textContent);

type Page = Awaited<ReturnType<typeof opened>>;

/** The model proposes these, and has ended its turn. */
async function proposed(all: Page, ...each: object[]) {
  await all.begins();
  await all.says("Shorten it.");
  await all.tells(
    ...each.flatMap((one, at) => [asks(String(at), "propose_edit"), proposes(one, String(at))]),
  );
  await all.gives("turn", ended("answered"));
  return all;
}
const waiting = async (...each: object[]) => proposed(await opened(), ...each);

/** The page of a paper in which an engine had left this. */
async function left(all: Page, what: object) {
  await act(async () => all.assistant.proposals.open(FOLDER));
  await all.gives("unfinished", { ...NOTHING, ...what });
  return all;
}

describe("a change that waits", () => {
  test("is shown with what goes, what comes, why, and what the engine says above it", async () => {
    await waiting({ ...warned, passage: PROPOSAL.passage });
    expect(screen.getByRole("heading", { name: say("title", { count: 1 }) })).not.toBeNull();
    // What is not compared is said too.
    expect(page()).toContain(say("compares"));
    const shown = change()?.textContent ?? "";
    for (const one of [PROPOSAL.file, "Methods", PROPOSAL.why, WARNING.message, WARNING.hint]) {
      expect(shown).toContain(one);
    }
    expect([side("del"), side("ins")]).toEqual([[], [" twice"]]);
    expect(shown.indexOf(WARNING.message)).toBeLessThan(shown.indexOf("We counted"));
    // Not by colour alone, and heard as well as seen.
    expect(shown).toContain(say("legend"));
    expect(document.querySelector("ins .unseen")?.textContent).toContain(say("comes"));
  });

  test("shows both sides of what is replaced, and leaves the rest as it is", async () => {
    await waiting(TWO);
    expect([side("del"), side("ins")]).toEqual([["We"], ["They", " twice"]]);
    expect(document.querySelector(".changed")?.textContent).toContain(" counted");
  });

  test("shows the model's words as they are, whatever they look like", async () => {
    const odd = '<img src="https://example.org/?q=412"> ![x](https://example.org/x)';
    await waiting({
      ...PROPOSAL,
      ...{ words: odd, parts: [{ was: PROPOSAL.passage, now: odd }], why: odd },
    });
    expect(side("ins")).toEqual([odd]);
    expect(document.querySelectorAll(".proposed :is(img, a)")).toHaveLength(0);
  });

  test("a line end that goes is seen", async () => {
    const passage = "One.\nTwo.";
    const parts = [
      { was: "One.", now: "One." },
      { was: "\n", now: " " },
      { was: "Two.", now: "Two." },
    ];
    await waiting({ ...PROPOSAL, passage, words: "One. Two.", parts });
    expect(side("del")).toEqual(["↵\n"]);
  });

  test("is there once the model has ended, and the conversation says that it comes", async () => {
    const { begins, says, tells, gives } = await opened();
    await begins();
    await says("Shorten it.");
    await tells(asks("1", "propose_edit"), proposes(PROPOSAL));
    expect(change()).toBeNull();
    expect(chips()).toEqual([say("chips.later")]);
    await gives("turn", ended("answered"));
    expect(change()).not.toBeNull();
    expect(chips()).toEqual([say("chips.waits")]);
    // A screen reader hears that it came.
    expect(document.querySelector(".proposed [role=status]")?.textContent).toBe(
      say("title", { count: 1 }),
    );
    expect(document.querySelector(".use summary")?.textContent).toContain(
      ASSISTANT.tools.at(-1)?.title,
    );
  });

  test("one that cannot be read is said to be, and cannot be accepted", async () => {
    await waiting({ ...PROPOSAL, words: 3 });
    expect(page()).toContain(say("unreadable"));
    expect(change()).toBeNull();
  });

  test("of a translation, the page says what was not compared", async () => {
    await waiting({ ...PROPOSAL, purpose: "translation" });
    expect(change()?.textContent).toContain(say("translation"));
  });
});

describe("the person's answer", () => {
  test("accepting has it written, and says so where the change was", async () => {
    const { press, engine, gives, text, went } = await waiting(PROPOSAL);
    expect(engine.of("accept")).toEqual([]);
    await press(say("accept"));
    expect(change()?.textContent).toContain(say("doing.taking"));
    await press(say("leave"));
    expect(engine.of("refuse")).toEqual([]);
    await gives("accept", TAKEN);
    expect(engine.of("accept")).toHaveLength(1);
    expect(change()).toBeNull();
    expect(told()).toBe(say("answered.as proposed"));
    expect(chips()).toEqual([say("chips.as proposed")]);
    // The button that was pressed is gone, and what is said has the focus.
    expect(document.activeElement?.className).toBe("answered");
    await press(say("see"));
    expect(text.made).toEqual([[MAIN, PROPOSAL.words]]);
    expect(went.write).toBe(1);
  });

  test("where nobody can tell the place, the page says so, and the text is a press away", async () => {
    const { press, text, went } = await waiting(PROPOSAL);
    text.knows = "not-known";
    await press(say("see"));
    expect(went.write).toBe(0);
    expect(screen.getByRole("alert").textContent).toContain(say("no_place"));
    await press(i18n.t("build.to_text"));
    expect(went.write).toBe(1);
    // It is not said once the place is known.
    text.knows = "led";
    await press(say("see"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("leaving it out writes nothing, and the next one has the focus", async () => {
    const { press, engine, gives, user } = await waiting(PROPOSAL, TWO);
    expect(screen.getByRole("heading", { name: say("title", { count: 2 }) })).not.toBeNull();
    await user.click(first(say("leave")));
    await gives("refuse", null);
    expect(engine.of("accept")).toEqual([]);
    expect(told()).toBe(say("answered.left-out"));
    expect(button(say("see"))).not.toBeNull();
    expect(document.activeElement).toBe(change()?.querySelector("h4"));
    await press(say("accept"));
    expect(engine.of("accept")[0]?.params.proposal).toBe(TWO.proposal);
  });

  test("of several differences the person takes those that are ticked", async () => {
    const { press, engine, gives, user } = await waiting(TWO);
    const [one, other] = screen.getAllByRole<HTMLInputElement>("checkbox");
    expect([one?.checked, other?.checked]).toEqual([true, true]);
    if (one) await user.click(one);
    // What is shown is what would be in the text.
    expect([side("del"), side("ins")]).toEqual([[], [" twice"]]);
    await press(say("accept"));
    await gives("accept", { ...TAKEN, taken: "in part" });
    expect(engine.of("accept")[0]?.params.words).toBe("We counted twice.");
    expect(told()).toBe(say("answered.in part"));
  });

  test("a change with one difference has nothing to tick", async () => {
    await waiting(PROPOSAL);
    expect(screen.queryAllByRole("checkbox")).toEqual([]);
  });

  test("the person puts their own words, and sees them in its place", async () => {
    const { press, engine, gives, user } = await waiting(PROPOSAL);
    await press(say("word"));
    const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: say("own") });
    expect(field.value).toBe(PROPOSAL.words);
    await user.clear(field);
    await user.type(field, "They counted.");
    expect([side("del"), side("ins")]).toEqual([["We"], ["They"]]);
    expect(document.querySelector('.changed ins [data-from="person"]')).not.toBeNull();
    await press(say("accept"));
    await gives("accept", { ...TAKEN, taken: "changed" });
    expect(engine.of("accept")[0]?.params.words).toBe("They counted.");
    expect(told()).toBe(say("answered.changed"));
  });

  test("the words proposed can be had back", async () => {
    const { press } = await waiting(PROPOSAL);
    await press(say("word"));
    await press(say("unword"));
    expect(screen.queryByRole("textbox", { name: say("own") })).toBeNull();
    expect(side("ins")).toEqual([" twice"]);
  });

  test("what the change is for can be put right", async () => {
    const { press, user, engine } = await waiting(PROPOSAL);
    expect(change()?.textContent).toContain(say("purposes.editing"));
    const summary = change()?.querySelector("summary");
    if (summary) await user.click(summary);
    await press(new RegExp(say("purpose")));
    await user.click(screen.getByRole("option", { name: say("purposes.drafting") }));
    await press(say("accept"));
    expect(engine.of("accept")[0]?.params.purpose).toBe("drafting");
  });

  test("with text that is not saved in that file, the button says that it saves", async () => {
    const { press, text, engine } = await waiting(PROPOSAL);
    await act(async () => text.types());
    expect(button(say("accept"))).toBeNull();
    // What is said of sending stands by what sends.
    const note = screen.getByText(words("talk.unsaved"));
    const isAfter = change()?.compareDocumentPosition(note) === Node.DOCUMENT_POSITION_FOLLOWING;
    expect(isAfter).toBe(true);
    expect(change()?.textContent).toContain(say("unsaved"));
    await press(say("save_and_accept"));
    expect(engine.of("accept")).toHaveLength(1);
  });

  test("the person can look at the place first", async () => {
    const { press, text, went, engine } = await waiting(PROPOSAL);
    await press(say("see"));
    expect(text.shows).toEqual([[MAIN, PROPOSAL.passage]]);
    expect(went.write).toBe(1);
    expect(engine.of("accept")).toEqual([]);
  });
});

describe("where nothing is written", () => {
  test("a rule that stops it is said, with what was found, and it can be answered again", async () => {
    const { press, answers, gives } = await waiting(PROPOSAL);
    await press(say("accept"));
    await answers("accept", refused(-32005, { why: "facts", report: warned.report }));
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("the engine says why");
    expect(alert.textContent).toContain(WARNING.message);
    expect(told()).toBe("");
    await press(say("accept"));
    expect(screen.queryByRole("alert")).toBeNull();
    await gives("accept", TAKEN);
    expect(change()).toBeNull();
  });

  test.each([
    [refused(-32003, { digest: "3" }), "changed"],
    [refused(-32003, { digest: null }), "gone"],
    [{ kind: "given", value: 3 } as Talked, "unreadable"],
  ])("why is said for each", async (answer, why) => {
    const { press, answers } = await waiting(PROPOSAL);
    await press(say("accept"));
    await answers("accept", answer);
    expect(screen.getByRole("alert").textContent).toContain(say(`not_taken.${why}`));
  });

  test("the engine's own words are said where it could not write", async () => {
    const { press, answers } = await waiting(PROPOSAL);
    await press(say("accept"));
    await answers("accept", refused(-32004));
    expect(screen.getByRole("alert").textContent).toBe(
      `${say("not_taken.title")} the engine says why`,
    );
  });

  test("with two versions of the text, the person is led to choose", async () => {
    const { press, text, went, engine } = await waiting(PROPOSAL);
    text.instead = { kind: "unsettled" };
    await press(say("accept"));
    expect(engine.of("accept")).toEqual([]);
    expect(within(screen.getByRole("alert")).getByText(/two versions/)).not.toBeNull();
    await press(i18n.t("build.to_text"));
    expect([text.led, went.write]).toEqual([1, 1]);
  });

  test("a file that cannot be opened says why", async () => {
    const { press, text } = await waiting(PROPOSAL);
    text.instead = { kind: "not-opened", why: { kind: "refused", said: "another program has it" } };
    await press(say("accept"));
    expect(screen.getByRole("alert").textContent).toContain("another program has it");
  });

  test("an engine that stops says of each what is known of it", async () => {
    const { press, engine, user } = await waiting(PROPOSAL, TWO);
    await user.click(first(say("accept")));
    await act(async () => {
      engine.becomes("starting");
      engine.of("accept")[0]?.answer({ kind: "lost" });
      await settled();
    });
    expect(chips()).toEqual([say("chips.not-known"), say("chips.over")]);
    expect(change()).toBeNull();
    expect(told()).toBe(say("answered.not-known"));
    await press(words("talk.fresh"));
  });

  test("words the person typed can be had where their change has gone", async () => {
    const own = "We counted all the visits by hand.";
    const { press, engine, user } = await waiting(PROPOSAL, TWO);
    await user.click(first(say("word")));
    const field = screen.getByRole("textbox", { name: say("own") });
    await user.clear(field);
    await user.type(field, own);
    expect(document.querySelector(".typed")).toBeNull();
    await act(async () => engine.becomes("starting"));
    expect(change()).toBeNull();
    expect(told()).toBe(say("answered.over"));
    expect(document.querySelector(".typed")?.textContent).toBe(say("typed") + own);
    expect(document.activeElement?.className).toBe("answered");
    // The next conversation is another one, and says that what waits goes.
    await act(async () => engine.becomes("ready"));
    await press(words("talk.fresh"));
    expect(document.querySelector(".typed")).toBeNull();
  });

  test("they can too where the engine holds the change no more", async () => {
    const { press, answers, user } = await waiting(PROPOSAL);
    await press(say("word"));
    await user.type(screen.getByRole("textbox", { name: say("own") }), " By hand.");
    await press(say("accept"));
    await answers("accept", refused(-32005, { why: "gone", report: null }));
    expect(told()).toBe(say("answered.gone"));
    expect(document.querySelector(".typed")?.textContent).toContain("We counted twice. By hand.");
  });

  test("a new conversation says that it takes along what waits", async () => {
    const { press, engine } = await waiting(PROPOSAL);
    expect(page()).toContain(words("talk.fresh_waits"));
    await press(words("talk.fresh"));
    expect(change()).toBeNull();
    expect(engine.of("end")).toHaveLength(1);
  });

  test("a conversation that cannot be recorded leads to another one", async () => {
    const all = await opened();
    await all.begins();
    await all.says("one");
    await all.gives(
      "turn",
      ended("failed", { kind: "record", why: "ai-use is held", waits: true }),
    );
    expect(page()).toContain("ai-use is held");
    expect(button(words("ended.again"))).toBeNull();
    expect(document.querySelector(".way")?.textContent).toBe(words("talk.fresh"));
  });
});

describe("what an engine that stopped had left", () => {
  test("a change it did not write is proposed again, before any conversation", async () => {
    const all = await opened();
    await left(all, { offered: [{ ...PROPOSAL, why: null }] });
    expect(change()?.textContent).toContain(say("again"));
    expect(change()?.textContent).not.toContain(say("why"));
    await all.press(say("accept"));
    await all.gives("accept", TAKEN);
    expect(told()).toBe(say("answered.as proposed"));
  });

  test("of one that nobody can tell of, the person says whether it is in the text", async () => {
    const all = await opened();
    await left(all, { asks: [ASK, { ...ASK, change: "another" }] });
    expect([side("del"), side("ins")]).toEqual([
      [ASK.passage, ASK.passage],
      [ASK.words, ASK.words],
    ]);
    // The new words can be in the text for another reason, and are looked for with those they replace.
    await all.user.click(first(say("ask.look")));
    expect(all.text.shows).toEqual([[MAIN, ASK.words, ASK.passage]]);
    await all.user.click(first(say("ask.no")));
    expect(all.engine.of("settle")[0]?.params).toMatchObject({ change: ASK.change, is_in: false });
    await all.gives("settle", null);
    expect(document.querySelectorAll("article.change")).toHaveLength(1);
    expect(document.activeElement).toBe(change()?.querySelector("h2"));
    await all.press(say("ask.yes"));
    await all.answers("settle", refused(-32004));
    expect(screen.getByRole("alert").textContent).toContain(say("ask.failed"));
  });

  test("files it cannot look at are named, and it can be asked again", async () => {
    const all = await opened();
    await left(all, { unread: [MORE] });
    expect(document.querySelector(".left-behind")?.textContent).toContain(MORE);
    await all.press(say("look"));
    await all.gives("unfinished", NOTHING);
    expect(document.querySelector(".left-behind")?.textContent).toBe("");
  });
});

describe("the other pages", () => {
  test("the project's page says that changes wait, and leads to them", async () => {
    const { assistant, press } = await projectOpened(undefined, undefined, {
      ...CAPABLE,
      assistant: ASSISTANT,
    } as never);
    expect(button(say("go"))).toBeNull();
    await act(async () => {
      const { readProposal } = await import("../../src/engine/proposed.ts");
      const proposal = readProposal(PROPOSAL);
      if (proposal) assistant.proposals.comes("one", proposal);
      assistant.proposals.shown();
    });
    expect(page()).toContain(say("title", { count: 1 }));
    await press(say("go"));
    expect(await screen.findByRole("heading", { name: words("title") })).not.toBeNull();
  });

  test("led to words of the text, the person comes to them and not to the page's title", async () => {
    const app = await writingOpened();
    await app.user.click(fileButton(MORE));
    await app.press(i18n.t("write.back"));
    await act(async () => app.writing.of(ROOT).lead(MAIN, "We counted."));
    await app.press("Write");
    const main = app.made[0];
    expect(main?.selected).toEqual([11, 22]);
    expect(main?.focused).toBe(1);
    expect(document.activeElement?.tagName).not.toBe("H1");
  });
});

const STATES: [string, (all: Page) => Promise<unknown>][] = [
  ["a change", (all) => proposed(all, warned)],
  [
    "a change of a translation, in the person's words",
    async (all) => {
      await proposed(all, { ...TWO, purpose: "translation" });
      await all.press(say("word"));
    },
  ],
  [
    "two differences, and text that is not saved",
    async (all) => {
      await proposed(all, TWO, PROPOSAL);
      await act(async () => all.text.types());
    },
  ],
  [
    "a change that is stopped",
    async (all) => {
      await proposed(all, PROPOSAL);
      await all.press(say("accept"));
      await all.answers("accept", refused(-32005, { why: "facts", report: warned.report }));
    },
  ],
  [
    "a change that is in the text",
    async (all) => {
      await proposed(all, PROPOSAL, { ...PROPOSAL, words: 3 });
      await all.press(say("accept"));
      await all.gives("accept", TAKEN);
    },
  ],
  [
    "words the person typed for a change that has gone, and a place nobody can tell",
    async (all) => {
      await proposed(all, PROPOSAL);
      all.text.knows = "not-known";
      await all.press(say("word"));
      await all.press(say("see"));
      await act(async () => all.engine.becomes("starting"));
    },
  ],
  [
    "what was left",
    (all) => left(all, { offered: [{ ...PROPOSAL, why: null }], asks: [ASK], unread: [MORE] }),
  ],
];

describe("every state", () => {
  afterEach(() => i18n.changeLanguage("en"));

  test.each(STATES)("%s can be used by everyone", async (_, reach) => {
    await reach(await opened());
    const rules = { region: { enabled: false }, "color-contrast": { enabled: false } };
    const { violations } = await axe.run(document.body, { rules });
    expect(violations.map((one) => [one.id, one.nodes.map((node) => node.html)])).toEqual([]);
  });

  test.each(STATES)("%s has no word outside the catalogue", async (_, reach) => {
    await i18n.changeLanguage(INVENTED);
    await reach(await opened());
    expect(notTranslated(document.body)).toEqual([]);
  });
});
