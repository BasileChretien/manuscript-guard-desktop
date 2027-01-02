// The wordings that the panel's readers ask for, as the person is shown them in the text and answers them.

import "vscode-jsonrpc/node";
import { act, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, test } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import type { Raised, Told } from "../../src/panel/told.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { FOLDER, opened, words } from "../support/panel-page.tsx";
import { FIRST, raised, reading, SECOND, TOLD } from "../support/panel-rounds.ts";
import { WARNING } from "../support/proposed.ts";
import {
  ASKED,
  CHANGE,
  given,
  noPlace,
  not,
  offering,
  RECORD,
  TEXT,
  wordingParts,
} from "../support/wordings.ts";
import { opened as projectOpened } from "../support/write-page.tsx";
import { digestOf, MAIN, ROOT } from "../support/writing.ts";

afterEach(() => i18n.changeLanguage("en"));

const EDIT = { old: ASKED.old, new: ASKED.new };
const AFTER = TEXT.replace("We counted", "Two of us counted");
const TAKEN = { file: MAIN, text: AFTER, digest: digestOf(AFTER), taken: "as proposed" };
/** Another that the point asks for, in the same paragraph. */
const OTHER = { old: "all of it", new: "each of them" };
const TWO = offering({
  suggestions: [ASKED, { ...ASKED, ...OTHER, edit: 2 }],
  proposals: [
    { suggestion: 1, change: CHANGE },
    {
      suggestion: 2,
      change: {
        ...{ ...CHANGE, proposal: "b".repeat(16), passage: OTHER.old, words: OTHER.new },
        parts: [{ was: OTHER.old, now: OTHER.new }],
      },
    },
  ],
});
const say = (key: string, more = {}) => words(`wording.${key}`, more);
const ACCEPT = say("accept_for", { words: CHANGE.words });
const REFUSE = say("refuse_for", { words: CHANGE.words });
const page = () => document.body.textContent ?? "";
const button = (name: string) => screen.queryByRole("button", { name });
const change = () => document.querySelector<HTMLElement>("article.change");

/** What the readers wrote, where the one point of the last round is this. */
const asking = (point: Partial<Raised> = {}): Told => ({
  ...TOLD,
  rounds: [
    FIRST,
    {
      ...SECOND,
      reviewers: [
        {
          ...{ id: "statistics", role: "Statistician" },
          asked: [{ reader: "mistral/large", filed: true }],
          readings: [
            reading("mistral/large", [
              raised("s1", { severity: "major", edits: [EDIT], ...point }),
              raised("s2", { severity: "major" }),
            ]),
          ],
        },
      ],
    },
  ],
});

/** The page that has told what they wrote, and the engine where their wordings go. */
async function shown(answer: object | null = offering(), told = asking(), text = TEXT) {
  const its = wordingParts(text);
  const all = await opened(undefined, undefined, { wordings: its.parts }, its.writing);
  await all.tells(told);
  const offers = async (now: object) => act(async () => its.engine.answers(given(now)));
  const gives = async (now: Parameters<typeof its.engine.answers>[0]) =>
    act(async () => its.engine.answers(now));
  if (answer) await offers(answer);
  const writes = async (taken: Parameters<typeof its.writes>[0]) =>
    act(async () => its.writes(taken));
  return { ...all, ...its, offers, gives, writes };
}

describe("a wording that can be put in the text", () => {
  test("is shown in its paragraph, struck through and underlined, with its two buttons", async () => {
    const { engine } = await shown();
    const text = document.querySelector(".changed");
    const plain = text?.cloneNode(true) as Element;
    for (const one of plain.querySelectorAll(".unseen")) one.remove();
    expect(plain.textContent).toBe(
      "At first we read all of it. WeTwo of us counted the reports, and then the cases.",
    );
    expect(plain.querySelector("del")?.textContent).toBe("We");
    expect(plain.querySelector("ins")?.textContent).toBe("Two of us");
    // What comes is the reader's, and what stands there the person's.
    expect(plain.querySelector("ins [data-from]")?.getAttribute("data-from")).toBe("outside");
    expect(plain.querySelector("del [data-from]")?.getAttribute("data-from")).toBe("person");
    expect(page()).toContain(words("assistant.proposed.legend"));
    expect(change()?.textContent).toContain(MAIN);
    expect(change()?.textContent).toContain("Methods");
    expect(button(ACCEPT)?.textContent).toBe("Accept");
    expect(button(REFUSE)?.textContent).toBe("Refuse");
    // To show it writes nothing.
    expect(engine.names).toEqual(["review/suggestions"]);
  });

  test("has what the engine says of it above it", async () => {
    const report = { ok: true, counts: {}, findings: [WARNING] };
    await shown(offering({ proposals: [{ suggestion: 1, change: { ...CHANGE, report } }] }));
    const says = change()?.textContent ?? "";
    expect(says.indexOf(WARNING.message)).toBeGreaterThan(-1);
    expect(says.indexOf(WARNING.message)).toBeLessThan(says.indexOf("Two of us"));
  });

  test("is put in on the person's press, and the page says what came of it", async () => {
    const { press, writes, engine, runs } = await shown();
    await press(ACCEPT);
    expect(page()).toContain(say("doing.taking"));
    // Nothing else of the panel begins while the record is being written.
    expect(button(words("wrote.again"))?.getAttribute("aria-disabled")).toBe("true");
    await writes(TAKEN);
    expect(engine.asked.at(-1)).toMatchObject({
      request: "assistant/accept",
      params: { proposal: CHANGE.proposal, text: TEXT, words: null },
    });
    expect(page()).toContain(say("taken.as proposed"));
    expect(change()).toBeNull();
    // The button that was pressed is gone, and the focus is at what is said.
    expect(document.activeElement?.textContent).toBe(say("taken.as proposed"));
    // The records are read again, for the answer that the point has now.
    await waitFor(() => expect(runs()).toHaveLength(2));
    expect(runs().at(-1)?.params.command).toBe("review");
  });

  test("once it is in, the page says so and not that the wording is there already", async () => {
    const { press, writes, offers, answers } = await shown();
    await press(ACCEPT);
    await writes(TAKEN);
    const answer = { resolution: "Taken.", resolved_on: null, overridden: null };
    const told = asking({ answered: true, answer: { ...answer, overridden_by: null } });
    await answers({ result: { exit: 0, line: [], json: told } });
    const reads = { ...ASKED, state: "reads-so", answered: true, passage: null };
    await offers(offering({ suggestions: [reads], proposals: [] }));
    expect(page()).toContain(say("taken.as proposed"));
    expect(page()).not.toContain(say("reads_so"));
    expect(page()).toContain("Taken.");
  });

  test("is refused with nothing written, and the page says that the point is still open", async () => {
    const { press, gives, engine, texts } = await shown();
    await press(REFUSE);
    await gives(given(null));
    expect(engine.names.at(-1)).toBe("assistant/refuse");
    expect(texts.files.get(MAIN)).toBe(TEXT);
    expect(change()).toBeNull();
    expect(page().split(say("refused"))).toHaveLength(2);
    expect(document.activeElement?.textContent).toBe(say("refused"));
    // Where it can be answered.
    expect(button(words("wrote.answer.open_for", { point: "The point s1." }))).not.toBeNull();
  });

  test("beside another that was taken, its decision is added to the answer", async () => {
    const { press, gives } = await shown(
      offering({ suggestions: [{ ...ASKED, answered: true }] }),
      asking({ answered: true }),
    );
    expect(page()).toContain(say("added"));
    await press(REFUSE);
    await gives(given(null));
    expect(page()).toContain(say("refused_in_answer"));
  });

  test("is taken in the person's own words, and these can be thrown away", async () => {
    const { press, user, writes, engine } = await shown();
    await press(words("assistant.proposed.word"));
    const field = screen.getByLabelText(new RegExp(`^${words("assistant.proposed.own")}`));
    expect(field).toHaveProperty("value", CHANGE.words);
    expect(page()).toContain(say("own_help"));
    await user.clear(field);
    await user.type(field, "Both of us counted");
    const ins = document.querySelector(".changed ins [data-from]");
    expect(ins?.getAttribute("data-from")).toBe("person");
    await press(say("unword"));
    expect(screen.queryByLabelText(new RegExp(`^${words("assistant.proposed.own")}`))).toBeNull();
    await press(words("assistant.proposed.word"));
    await user.type(
      screen.getByLabelText(new RegExp(`^${words("assistant.proposed.own")}`)),
      " them",
    );
    await press(say("accept_for", { words: "Two of us counted them" }));
    await writes({ ...TAKEN, taken: "changed" });
    expect(engine.asked.at(-1)?.params.words).toBe("Two of us counted them");
    expect(page()).toContain(say("taken.changed"));
  });

  test("with two differences, one can be left", async () => {
    const parts = [
      { was: "We", now: "Two of us" },
      { was: " counted", now: " have counted" },
    ];
    const two = { ...CHANGE, parts, words: "Two of us have counted" };
    const { user, press, writes, engine } = await shown(
      offering({ proposals: [{ suggestion: 1, change: two }] }),
    );
    const [first] = screen.getAllByRole("checkbox");
    if (!first) throw new Error("no difference can be left");
    await user.click(first);
    await press(say("accept_for", { words: "We have counted" }));
    await writes({ ...TAKEN, taken: "in part" });
    expect(engine.asked.at(-1)?.params.words).toBe("We have counted");
    expect(page()).toContain(say("taken.in part"));
  });

  test("where its paragraph has changed since, nothing is asked, and the page says so", async () => {
    const { press, engine, texts, answers, offers } = await shown();
    texts.files.set(MAIN, TEXT.replace("all of it", "half of it"));
    await press(ACCEPT);
    await waitFor(() => expect(page()).toContain(say("moved")));
    expect(engine.names).toEqual(["review/suggestions"]);
    await answers({ result: { exit: 0, line: [], json: asking() } });
    await offers(offering());
    expect(document.querySelector(".changed")?.textContent).toContain("we read half of it.");
    expect(page()).toContain(say("moved"));
  });

  test.each([
    ["the file has changed", not(-32003, { digest: null }), "assistant.proposed.not_taken.gone"],
    ["a rule stops it", not(-32005, { why: "no-place" }), "assistant.proposed.not_taken.not-taken"],
    ["the engine holds it no more", not(-32005, { why: "gone" }), "wording.gone"],
    ["the engine cannot be understood", given(3), "wording.not-known"],
  ])("where %s, the page says that it was not put in", async (_what, answer, key) => {
    const { press, gives } = await shown();
    await press(ACCEPT);
    await gives(answer);
    expect(page()).toContain(words(key));
    expect(page()).not.toContain(say("taken.as proposed"));
    expect(change()).not.toBeNull();
  });

  test("its buttons wait while the page does something else, and what was pressed then does nothing", async () => {
    const { press, engine } = await shown();
    await press(words("panel.look"));
    expect(button(ACCEPT)?.getAttribute("aria-disabled")).toBe("true");
    await press(ACCEPT);
    await press(REFUSE);
    expect(engine.names).toEqual(["review/suggestions"]);
  });

  test("its buttons wait while its place is looked for again", async () => {
    const { panel, offers } = await shown();
    void act(() => void panel.wordings.ask(FOLDER, 2));
    for (const name of [ACCEPT, REFUSE]) {
      expect(button(name)?.getAttribute("aria-disabled")).toBe("true");
    }
    await offers(offering());
    expect(button(ACCEPT)?.getAttribute("aria-disabled")).not.toBe("true");
  });

  test("once it is refused the page says so, also as another is answered", async () => {
    const { press, gives } = await shown(TWO, asking({ edits: [EDIT, OTHER] }));
    await press(REFUSE);
    await gives(given(null));
    await press(say("refuse_for", { words: OTHER.new }));
    expect(page().split(say("refused"))).toHaveLength(2);
    await gives(given(null));
    expect(page().split(say("refused"))).toHaveLength(3);
  });

  const ANSWER = { resolution: "Done.", resolved_on: null, overridden: null, overridden_by: null };

  test("once it is refused and its point answered below, the point is not said to have no answer", async () => {
    const { press, gives, answers, offers } = await shown();
    await press(REFUSE);
    await gives(given(null));
    const told = asking({ answered: true, answer: ANSWER });
    await answers({ result: { exit: 0, line: [], json: told } });
    await offers(offering({ suggestions: [{ ...ASKED, answered: true }], proposals: [] }));
    expect(page()).not.toContain(say("refused"));
    expect(page()).toContain(say("decided"));
  });

  test("nor where another of its point was taken after it", async () => {
    const edits = [EDIT, OTHER];
    const { press, gives, writes, answers, offers, runs } = await shown(TWO, asking({ edits }));
    await press(say("refuse_for", { words: OTHER.new }));
    await gives(given(null));
    await press(ACCEPT);
    await writes(TAKEN);
    const told = asking({ edits, answered: true, answer: ANSWER });
    const reads = () => answers({ result: { exit: 0, line: [], json: told } });
    // The app let go of the reading after the first, and begins another once that has ended.
    await reads();
    await waitFor(() => expect(runs()).toHaveLength(3));
    await reads();
    const suggestions = [
      { ...ASKED, state: "reads-so", answered: true, passage: null },
      { ...ASKED, ...OTHER, edit: 2, answered: true },
    ];
    await offers(offering({ suggestions, proposals: [] }));
    expect(page()).toContain(say("taken.as proposed"));
    expect(page()).not.toContain(say("refused"));
    expect(page()).toContain(say("decided"));
  });

  test("as it is written, the app lets go of the records it was reading", async () => {
    const { press, gives, runs, sent } = await shown(TWO, asking({ edits: [EDIT, OTHER] }));
    const ended = () => sent().filter((one) => one.method === "$/cancelRequest").length;
    await press(REFUSE);
    await gives(given(null));
    // The app reads them by itself now, and lets go of that.
    await waitFor(() => expect(runs()).toHaveLength(2));
    expect(ended()).toBe(0);
    await press(say("accept_for", { words: OTHER.new }));
    expect(ended()).toBe(1);
  });

  test("while it is being written, none can be read either", async () => {
    const { press, runs, panel } = await shown();
    await press(ACCEPT);
    await act(async () => void panel.wrote.look(FOLDER));
    expect(runs()).toHaveLength(1);
  });
});

describe("a wording that cannot be put in the text", () => {
  const plain = () => {
    expect(change()).toBeNull();
    expect(page()).toContain(words("wrote.edit_old"));
    expect(page()).toContain(ASKED.old);
    expect(page()).toContain(ASKED.new);
  };

  test("has the engine's reason, and where its words stand", async () => {
    const places = [...ASKED.places, { file: MAIN, line: 9, section: null }];
    await shown(noPlace({ places }));
    plain();
    expect(page()).toContain(say("no_place"));
    const why = screen.getByText("The text has these words nowhere.");
    expect(why.closest("[data-from=engine]")).not.toBeNull();
    expect(page()).toContain(say("line", { line: 3 }));
    expect(page()).toContain(say("line", { line: 9 }));
  });

  test("where the text reads so already, the point still has to be answered", async () => {
    const reads = { ...ASKED, state: "reads-so", passage: null };
    const { offers, panel } = await shown(offering({ suggestions: [reads], proposals: [] }));
    plain();
    expect(page()).toContain(say("reads_so"));
    expect(page()).toContain(say("still_open"));
    void act(() => void panel.wordings.ask(FOLDER, 2));
    await offers(offering({ suggestions: [{ ...reads, answered: true }], proposals: [] }));
    expect(page()).not.toContain(say("still_open"));
  });

  test("one of a point with an answer, and one in a file that cannot be changed, say so", async () => {
    const { offers, panel } = await shown(offering({ proposals: [] }));
    plain();
    expect(page()).toContain(say("not_offered"));
    void act(() => void panel.wordings.ask(FOLDER, 2));
    await offers(offering({ suggestions: [{ ...ASKED, answered: true }], proposals: [] }));
    expect(page()).toContain(say("decided"));
  });

  test("before it is known, both wordings are there and nothing is said of the text", async () => {
    await shown(null);
    plain();
    expect(page()).toContain(say("looking"));
    for (const key of ["no_place", "reads_so", "not_offered", "decided"]) {
      expect(page()).not.toContain(say(key));
    }
  });
});

describe("the wordings of a round", () => {
  test("where nobody asks for other words, nothing is said of them", async () => {
    const { engine } = await shown(null, asking({ edits: [] }));
    expect(engine.asked).toEqual([]);
    expect(page()).not.toContain(say("says"));
  });

  test("those of an earlier round are looked for when it is asked for", async () => {
    const told = asking();
    const [second] = told.rounds.slice(1);
    if (!second) throw new Error("no second round");
    const third = { ...second, round: 3, file: "review/panel-3.yaml" };
    const { user, engine } = await shown(offering({ round: 3 }), {
      ...told,
      rounds: [second, third],
    });
    const look = screen.getAllByText(say("look")).map((one) => one.closest("button"));
    expect(look).toHaveLength(1);
    await user.click(look[0] as HTMLElement);
    expect(engine.asked.map(({ params }) => params.round)).toEqual([3, 2]);
  });

  test("why they could not be looked for is said, and it is asked again on a press", async () => {
    const { gives, press, engine, offers } = await shown(null);
    await gives(not(-32602));
    expect(page()).toContain(say("failed"));
    expect(page()).toContain("the engine says why");
    await press(say("look_again"));
    expect(engine.asked).toHaveLength(2);
    await offers(offering());
    expect(page()).not.toContain(say("failed"));
    expect(change()).not.toBeNull();
  });

  test("the readings whose wordings the engine does not give are named, each with why", async () => {
    const left_out = [
      { file: "review/round-2/one.yaml", why: "not-sealed" },
      { file: "review/round-2/two.yaml", why: "altered" },
      { file: "review/round-2/three.yaml", why: "refused" },
    ];
    await shown(offering({ left_out }));
    const list = screen.getByText(say("left_out")).parentElement as HTMLElement;
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((one) => one.textContent),
    ).toEqual(left_out.map(({ file, why }) => `${file} ${say(`unread.${why}`)}`));
  });

  test("words of the person's for a change that is another now are shown beside it", async () => {
    const { press, user, offers, panel } = await shown();
    await press(words("assistant.proposed.word"));
    await user.type(
      screen.getByLabelText(new RegExp(`^${words("assistant.proposed.own")}`)),
      " them",
    );
    void act(() => void panel.wordings.ask(FOLDER, 2));
    await offers(noPlace());
    expect(page()).toContain(say("typed"));
    expect(document.querySelector(".typed blockquote")?.textContent).toBe("Two of us counted them");
  });
});

describe("the way to the text", () => {
  /** The panel's page of the paper in this folder, with the project open that is in ROOT. */
  async function inProject(folder = ROOT) {
    const app = await projectOpened();
    app.shell.texts.files.set(MAIN, TEXT);
    await app.press(words("menu.panel"));
    await app.user.type(screen.getByLabelText(new RegExp(`^${words("panel.folder")}`)), folder);
    await app.press(words("wrote.show"));
    await app.ends("review", asking());
    await act(async () => app.offers.answers(given(offering())));
    return app;
  }

  test("leads to where the change would be, in the project that is open", async () => {
    const app = await inProject();
    const before = app.runs().length;
    await app.press(words("assistant.proposed.see"));
    await screen.findByRole("heading", { level: 2, name: MAIN });
    // It is not opened anew, which would look at all of it again.
    expect(app.runs()).toHaveLength(before);
    const at = TEXT.indexOf("We counted");
    expect(app.editor().selected).toEqual([at, at + "We counted".length]);
    // At the next press on the project, it is at its beginning.
    await app.press(words("menu.project"));
    expect(screen.queryByRole("heading", { level: 2, name: MAIN })).toBeNull();
  });

  test("leads to what was put in", async () => {
    const app = await inProject();
    await app.press(ACCEPT);
    app.shell.texts.files.set(MAIN, AFTER);
    await act(async () => app.offers.answers(given(TAKEN)));
    await app.press(words("assistant.proposed.see"));
    await screen.findByRole("heading", { level: 2, name: MAIN });
    expect(app.editor().text).toBe(AFTER);
    const at = AFTER.indexOf("Two of us counted");
    expect(app.editor().selected).toEqual([at, at + "Two of us counted".length]);
  });

  test("text that is not saved is said to be saved with it", async () => {
    const app = await projectOpened();
    app.shell.texts.files.set(MAIN, TEXT);
    await app.press("Write");
    await screen.findByRole("heading", { level: 2, name: MAIN });
    await app.type(`${TEXT}\nMore of it.\n`);
    await app.press(words("menu.panel"));
    await app.user.type(screen.getByLabelText(new RegExp(`^${words("panel.folder")}`)), ROOT);
    await app.press(words("wrote.show"));
    await app.ends("review", asking());
    await act(async () => app.offers.answers(given(offering())));
    expect(page()).toContain(words("assistant.proposed.unsaved"));
    await app.press(say("save_and_accept_for", { words: CHANGE.words }));
    expect(app.offers.asked.at(-1)?.params.text).toBe(`${TEXT}\nMore of it.\n`);
  });

  test("says that it opens the paper where that is not the one that is open", async () => {
    const app = await inProject("C:/papers/another");
    expect(button(words("assistant.proposed.see"))).toBeNull();
    await app.press(say("see_and_open"));
    await screen.findByRole("heading", { level: 2, name: MAIN });
    expect(app.runs().at(-1)?.params.folder).toBe("C:/papers/another");
  });
});

test("the page has no fault that axe finds, and no word outside the catalogue", async () => {
  await i18n.changeLanguage(INVENTED);
  const report = { ok: true, counts: {}, findings: [WARNING] };
  const second = { ...ASKED, edit: 2, old: "all of it", new: "each of them" };
  const { press, gives } = await shown(
    offering({
      suggestions: [
        ASKED,
        { ...second, state: "no-place", why: { code: "twice", says: "It is there twice." } },
      ],
      left_out: [{ file: RECORD, why: "altered" }],
      proposals: [{ suggestion: 1, change: { ...CHANGE, report } }],
    }),
    asking({ edits: [EDIT, { old: "all of it", new: "each of them" }] }),
  );
  const main = screen.getByRole("main");
  expect(notTranslated(main)).toEqual([]);
  expect((await axe.run(main)).violations).toEqual([]);
  await press(say("refuse_for", { words: CHANGE.words }));
  await gives(given(null));
  expect(notTranslated(main)).toEqual([]);
  expect((await axe.run(main)).violations).toEqual([]);
});
