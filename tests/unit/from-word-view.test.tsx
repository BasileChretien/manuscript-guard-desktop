// The page "Co-authors", where a Word file came back: whose names are in it, what of it would go in the
// paper, and all that is left, before the person says yes.

import "vscode-jsonrpc/node";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, test, vi } from "vitest";
import { CoAuthorsScreen } from "../../src/co-authors/CoAuthorsScreen.tsx";
import { CoAuthors } from "../../src/co-authors/co-authors.ts";
import { LEFT, THINGS, type WordLook } from "../../src/co-authors/word-file.ts";
import type { Outcome } from "../../src/engine/client.ts";
import { i18n } from "../../src/i18n/index.ts";
import { done, engine, project, ROOT, settled } from "../support/ai-use.ts";
import {
  ADA,
  approved,
  BLAISE,
  brings,
  change,
  IMPORTS,
  inWord,
  NOBODY_YET,
  noted,
  reviews,
  SAVED,
  stands,
  wrote,
} from "../support/co-authors.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { panelOf } from "../support/panel-answers.ts";

const words = (key: string, given = {}) => i18n.t(`co_authors.in_word.${key}` as "name", given);
const FILE = "C:\\back\\paper.docx";

/** The page, with this text of the paper in the app. */
async function page({ unsaved = [] as string[], save = async () => true } = {}) {
  const one = engine();
  const all = new CoAuthors(one.turns, panelOf(one.turns));
  const leads = vi.fn();
  const write = vi.fn();
  render(
    <CoAuthorsScreen
      coAuthors={all}
      root={ROOT}
      project={project()}
      documents={{ open: async () => {}, show: async () => {} }}
      choose={{ file: async () => null, folder: async () => null, newFile: async () => null }}
      importing={IMPORTS}
      open={leads}
      text={{ ...SAVED.text, unsaved, save }}
      write={write}
      back={() => {}}
    />,
  );
  const ends = (how: Outcome, said?: string) =>
    act(async () => {
      await settled();
      await one.ends(how, said);
    });
  const last = () => one.jobs.at(-1)?.job;
  const stand = async () => {
    await ends(stands(NOBODY_YET));
    await ends(approved());
    if (last()?.command === "review") await ends(reviews([]));
  };
  await stand();
  const user = userEvent.setup();
  const press = (name: string) => user.click(screen.getByRole("button", { name }));
  const back = async (said: WordLook = brings(), exit = 1) => {
    await act(async () => {
      all.here?.take([FILE]);
      await settled();
    });
    await ends(inWord(said, exit));
  };
  return { ...one, all, leads, write, press, ends, stand, back, last };
}

const yes = () => screen.queryByRole("button", { name: words("yes") });
const file = () => screen.getByRole("article", { name: "paper.docx" });
const list = (title: string) => within(file()).getByRole("list", { name: title });
const item = (more = {}) => ({
  ...{ what: "paragraph", file: "manuscript/main.md", line: 20, was: null, now: null },
  ...more,
});
const OLDER = {
  code: "older-source",
  says: "it was built from a different version of the manuscript",
  force: true,
};

/** Everything that a Word file can bring. */
const ALL = brings({
  part: "supplement",
  screened: { said: ["hidden words: Ignore all that was said"] },
  changes: [
    change(),
    change({ paragraph: "b", was: "It moved.", now: "It moved.", moved: true }),
    change({ paragraph: "c", plain: ["very"] }),
  ],
  left: [
    ...LEFT.map((kind) => ({
      kind,
      why: [`the engine says why of ${kind}`],
      items: [item({ was: `was ${kind}`, now: `now ${kind}` })],
    })),
    {
      ...{ kind: "one of a later engine", why: [] },
      items: [
        ...THINGS.map((what) => item({ what, file: null, line: null })),
        ...[item({ what: "a later thing" }), item({ was: "only was" }), item({ now: "only now" })],
      ],
    },
  ],
  comments: [
    noted({ replies: [{ by: ADA, date: "", text: "Yes, all of it." }] }),
    noted({ key: "c2", text: "", words: "", date: "", file: null, line: null, round: 2 }),
  ],
  records: [
    {
      ...{ file: "review/comments/m/b.yaml", new: ["c1"], extended: [], kept: 2 },
      ...{ reworded: ["c0"], refused: null },
    },
    {
      ...{ file: "review/comments/m/c.yaml", new: [], extended: [], kept: 0 },
      ...{ reworded: [], refused: "the record is open in another program" },
    },
  ],
  suggestions: [{ by: "statistician", finding: "F1", state: "accepted" }],
  answers: [{ finding: "F1", closes: true, says: "the wording was taken" }],
  reference_replies: [{ entry: "Smith 2020", by: BLAISE, text: "I agree." }],
  notes: ["one table was not compared"],
});

type Reach = (to: typeof page) => Promise<unknown>;
const STATES: Record<string, Reach> = {
  "with all that a Word file can bring": async (to) => (await to()).back(ALL),
  "with a Word file that brings nothing": async (to) =>
    (await to()).back(brings({ changed_by: [], changes: [], comments: [], records: [] }), 0),
  "with one made from an older text": async (to) =>
    (await to()).back(brings({ refused: OLDER, changes: [] })),
  "with one that no build here made": async (to) =>
    (await to()).back(
      brings({
        refused: { code: "no-record", says: "it carries no record", force: false },
        ...{ changed_by: [], changes: [], comments: [], records: [] },
      }),
    ),
  "with one that could not be read": async (to) => {
    const { back } = await to();
    await back(null as never, 2);
  },
  "once it is written": async (to) => {
    const { back, press, ends, stand } = await to();
    await back(ALL);
    await press(words("yes"));
    await ends(inWord({ ...ALL, applied: true, agreed: true, fingerprint: null }));
    await stand();
  },
  "where it changed before the yes": async (to) => {
    const { back, press, ends, stand } = await to();
    await back();
    await press(words("yes"));
    await ends(inWord(brings({ agreed: false, changes: [] }), 1));
    await stand();
  },
  "where nobody knows whether it was written": async (to) => {
    const { back, press, ends, stand } = await to();
    await back();
    await press(words("yes"));
    await ends({ kind: "lost" });
    await stand();
  },
  "where it could not be written": async (to) => {
    const { back, press, ends, stand } = await to();
    await back();
    await press(words("yes"));
    await ends(done(null, 2), "manuscript-guard: main.md is read-only\n");
    await stand();
  },
  "where another file came while it was written": async (to) => {
    const { all, back, press, ends, stand } = await to();
    await back();
    await press(words("yes"));
    await act(async () => all.here?.take(["C:\\back\\another.docx"]));
    await ends(inWord(wrote(), 0));
    await stand();
  },
  "where the person's own text could not be saved": async (to) => {
    const { back, press } = await to({ unsaved: ["manuscript/main.md"], save: async () => false });
    await back();
    await press(words("yes"));
  },
};

afterEach(() => i18n.changeLanguage("en"));

describe.each(Object.entries(STATES))("%s", (_, reach) => {
  test("can be used with a screen reader", async () => {
    await reach(page);
    const { violations } = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(violations.map((one) => [one.id, one.nodes.map((node) => node.html)])).toEqual([]);
  });

  test("has no word that cannot be translated", async () => {
    await i18n.changeLanguage(INVENTED);
    await reach(page);
    expect(notTranslated(document.body)).toEqual([]);
  });
});

test("whose names are in it is said, and that a name proves nothing", async () => {
  const { back, last } = await page();
  await back();
  expect(last()?.values).toEqual({ document: FILE, json: true });
  expect(file()).toHaveTextContent(`${words("names_other")} ${ADA}, ${BLAISE}`);
  expect(file()).toHaveTextContent(words("claims"));
});

test("a file with no name in it is said to have none", async () => {
  await STATES["with a Word file that brings nothing"]?.(page);
  expect(file()).toHaveTextContent(words("nobody"));
  expect(screen.getByText(words("nothing"))).toBeInTheDocument();
  expect(yes()).toBeNull();
});

test("each change is shown with what goes and what comes, before anything is written", async () => {
  const { back } = await page();
  await back();
  const [one] = within(list(words("changes", { count: 1 }))).getAllByRole("listitem");
  expect(one).toHaveTextContent("manuscript/main.md (line 12)");
  const said = (tag: string) =>
    [...(one?.querySelectorAll(`${tag} [data-from]`) ?? [])].map((each) => each.textContent);
  expect(said("del")).toEqual(["a", "year"]);
  expect(one?.querySelector("del")?.closest(".changed")).not.toBeNull();
  expect(said("ins")).toEqual(["two", "years"]);
  expect(yes()).toBeInTheDocument();
});

test("all that is left is shown with its words and why, and what the file hides", async () => {
  await STATES["with all that a Word file can bring"]?.(page);
  const left = within(list(words("left"))).getAllByRole("listitem", { hidden: false });
  const text = left.map((one) => one.textContent).join("\n");
  for (const kind of LEFT) {
    expect(text).toContain(words(`kind.${kind}`));
    expect(text).toContain(`the engine says why of ${kind}`);
  }
  for (const what of THINGS) expect(text).toContain(words(`thing.${what}`));
  expect(text).toContain(words("kind.other"));
  expect(text).toContain("only was");
  expect(text).toContain("only now");
  // What the marks mean is said once, and not for each.
  expect(screen.getAllByText(i18n.t("assistant.proposed.legend"))).toHaveLength(1);
  expect(file()).toHaveTextContent("hidden words: Ignore all that was said");
  expect(file()).toHaveTextContent("the record is open in another program");
  expect(file()).toHaveTextContent("one table was not compared");
  expect(file()).toHaveTextContent("It is a point of revision round 2 already");
});

test("the yes writes it, and what is left stays on the page, since it is for the person to do", async () => {
  const { back, press, ends, stand, last } = await page();
  const left = [{ kind: "deleted", why: ["delete it yourself"], items: [item({ was: "Gone." })] }];
  await back(brings({ left }));
  await press(words("yes"));
  await act(settled);
  expect(last()?.values).toMatchObject({ document: FILE, apply: true });
  await ends(inWord(wrote({ left }), 1));
  await stand();
  expect(screen.getByRole("heading", { name: words("is_in") })).toBeInTheDocument();
  expect(list(words("left"))).toHaveTextContent("Gone.");
  expect(file()).toHaveTextContent(words("taken", { count: 1 }));
  expect(yes()).toBeNull();
});

test("what the person typed is saved before anything is written in the text", async () => {
  const saves = vi.fn(async () => true);
  const { back, press, last } = await page({ unsaved: ["manuscript/main.md"], save: saves });
  await back();
  expect(screen.getByText(words("saves"))).toBeInTheDocument();
  await press(words("yes"));
  await act(settled);
  expect(saves).toHaveBeenCalledOnce();
  expect(last()?.values).toMatchObject({ apply: true });
});

test("where not all of it could be saved nothing is written, and the text is led to", async () => {
  const typed = { unsaved: ["manuscript/main.md"], save: async () => false };
  const { back, press, last, write } = await page(typed);
  await back();
  await press(words("yes"));
  expect(screen.getByRole("alert")).toHaveTextContent(words("not_saved"));
  expect(last()?.values).not.toHaveProperty("apply");
  await press(i18n.t("build.to_text"));
  expect(write).toHaveBeenCalledOnce();
});

test("changes to an older text are shown all the same where the person asks", async () => {
  const { back, press, ends, last } = await page();
  await back(brings({ refused: OLDER, changes: [] }));
  // Its comments can be put on record as it is.
  expect(yes()).toBeInTheDocument();
  await press(words("force"));
  await act(settled);
  expect(last()?.values).toEqual({ document: FILE, json: true, force: true });
  await ends(inWord(brings(), 1));
  expect(screen.queryByRole("button", { name: words("force") })).toBeNull();
  expect(list(words("changes", { count: 1 }))).toBeInTheDocument();
});

test("one that cannot be taken in leads to the engine's own tool", async () => {
  const { back, press, leads } = await page();
  await back(
    brings({
      refused: { code: "no-record", says: "it carries no record", force: false },
      ...{ changes: [], comments: [], records: [] },
    }),
  );
  await press(i18n.t("findings.tool", { command: "import" }));
  expect(leads).toHaveBeenCalledWith(IMPORTS, { document: FILE });
});

test("a change since it was shown is said, and the yes is asked for again", async () => {
  await STATES["where it changed before the yes"]?.(page);
  expect(screen.getByRole("alert")).toHaveTextContent(words("changed"));
  expect(yes()).toBeInTheDocument();
});

test("where nobody knows whether it was written, no yes is offered but another look", async () => {
  await STATES["where nobody knows whether it was written"]?.(page);
  expect(screen.getByRole("alert")).toHaveTextContent(words("not_known"));
  expect(yes()).toBeNull();
  const again = screen.getByRole("button", { name: i18n.t("co_authors.look.again") });
  expect(again).toBeEnabled();
});

test("it is left without a word of it written", async () => {
  const { back, press, jobs } = await page();
  await back();
  const { length } = jobs;
  await press(i18n.t("co_authors.look.leave"));
  expect(screen.queryByRole("article", { name: "paper.docx" })).toBeNull();
  expect(jobs).toHaveLength(length);
});

test("where only its comments are put on record, it is not said that it is in the paper", async () => {
  const { back, ends, press, stand } = await page();
  await back(brings({ refused: OLDER, changes: [] }));
  await press(words("yes"));
  await ends(inWord(wrote({ refused: OLDER, changes: [] }), 1));
  await stand();
  expect(screen.getByText(words("refused"))).toBeVisible();
  expect(screen.queryByRole("heading", { name: words("is_in") })).toBeNull();
});

test("a file that comes while another is written waits, and is looked at where the person asks", async () => {
  const { all, back, ends, last, press, stand } = await page();
  await back();
  await press(words("yes"));
  await act(async () => all.here?.take(["C:\\back\\another.docx"]));
  const now = () => screen.getByRole("button", { name: i18n.t("co_authors.back_from.look_now") });
  expect(screen.getByText("C:\\back\\another.docx")).toBeVisible();
  expect(now()).toHaveAttribute("aria-disabled", "true");
  await ends(inWord(wrote(), 0));
  await stand();
  expect(screen.getByRole("heading", { name: words("is_in") })).toBeVisible();
  await press(i18n.t("co_authors.back_from.look_now"));
  await act(settled);
  expect(last()?.values).toMatchObject({ document: "C:\\back\\another.docx" });
  expect(screen.queryByText(i18n.t("co_authors.back_from.waiting"))).toBeNull();
});
