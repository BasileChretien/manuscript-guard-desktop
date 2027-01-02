// The page "How AI was used": what it shows of the records, what it asks an author, and that nothing is
// declared but on their own yes.

import "vscode-jsonrpc/node";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, test, vi } from "vitest";
import { AiUseScreen } from "../../src/ai-use/AiUseScreen.tsx";
import { AiUses } from "../../src/ai-use/ai-use.ts";
import type { AiUse, OnRecord } from "../../src/ai-use/told.ts";
import type { Outcome } from "../../src/engine/client.ts";
import { i18n } from "../../src/i18n/index.ts";
import {
  ALL_SAID,
  CHAT,
  DECLARED,
  DECLARES,
  done,
  engine,
  HELPER,
  NOTHING_SAID,
  project,
  READING,
  ROOT,
  STATEMENT,
  says,
} from "../support/ai-use.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";

const words = (key: string, given = {}) => i18n.t(key as "name", given);

/** The page, with an engine that says `told`, and what a person does on it. */
async function page(told: AiUse | null = NOTHING_SAID) {
  const one = engine();
  const open = project();
  const all = new AiUses(one.turns);
  const write = vi.fn();
  const drawn = () => (
    <AiUseScreen
      command={DECLARES}
      use={all.of(ROOT)}
      project={open}
      back={() => {}}
      write={write}
    />
  );
  const view = render(drawn());
  const ends = (how: Outcome, said?: string) => act(() => one.ends(how, said));
  if (told) await ends(says(told));
  const user = userEvent.setup();
  const press = (name: string | RegExp) => user.click(screen.getByRole("button", { name }));
  const answers = (more: "yes" | "no") =>
    user.click(screen.getByRole("radio", { name: words(`ai_use.more.${more}`) }));
  const picks = async (label: string, option: string, among: HTMLElement = document.body) => {
    await user.click(within(among).getByRole("button", { name: new RegExp(words(label)) }));
    await user.click(await screen.findByRole("option", { name: option }));
  };
  const signs = (name = "Ada Example") => picks("ai_use.by.label", name);
  const field = (label: string, among: HTMLElement = document.body) =>
    within(among).getByLabelText(new RegExp(`^${words(label)}`));
  const puts = async (label: string, words: string) => {
    await user.click(field(label, tools().at(-1)));
    await user.paste(words);
  };
  const fills = async (use: { tool: string; provider: string | null; what: string }) => {
    await puts("ai_use.use.tool", use.tool);
    if (use.provider) await puts("ai_use.use.provider", use.provider);
    await puts("ai_use.use.what", use.what);
    await picks("ai_use.use.purpose", "editing the text", tools().at(-1));
  };
  const again = () => {
    view.unmount();
    render(drawn());
  };
  const declares = () => one.jobs.filter(({ job }) => job.command === "declare");
  return {
    ...{ ...one, open, user, write, ends, press, answers, picks, signs, field, fills },
    ...{ again, declares },
  };
}
type Page = Awaited<ReturnType<typeof page>>;

const tools = () => screen.queryAllByRole("group", { name: /^\W*Tool \d/ });
const part = (title: string) => {
  const heading = screen.getByRole("heading", { name: words(title) });
  const section = heading.closest("section");
  if (!section) throw new Error(`${title} heads no section`);
  return section;
};
const question = () => screen.queryByRole("alertdialog");
const ASK = "ai_use.declare";
const YES = "ai_use.question.yes";

const ASSISTED: OnRecord = {
  ...READING,
  provider: "anthropic",
  model: "a-model",
  reported: "a-model-1",
  record: "ai-use/2026-12-02-1.yaml",
  taken: 6,
  assistant: {
    answered: ["a-model-1", "a-model-2"],
    purposes: ["editing", "drafting"],
    as_proposed: 3,
    in_part: 1,
    changed: 2,
    refused: 4,
    unfinished: 1,
  },
};
const DAMAGED = [
  { record: "ai-use/one.yaml", why: "it is cut short", later: false },
  { record: "ai-use/two.yaml", why: "schema 2 is not known here", later: true },
];
/** What a later engine says beside, of the writing assistant. */
const LATER: AiUse = {
  ...ALL_SAID,
  kinds: [
    ...ALL_SAID.kinds,
    { kind: "assistant", title: "Work with the assistant", did: "helped", records: [ASSISTED] },
  ],
  damaged: DAMAGED,
  statement: { ...ALL_SAID.statement, text: null, why: "a record cannot be read" },
};
/** A model that read the journal's page, and nothing of the paper: the statement does not name it. */
const APART = {
  ...{ kind: "journal-page-reading", title: "Readings of the journal's instructions" },
  ...{ did: "read the journal's page", in_statement: false },
  records: [{ ...READING, model: "page-reader", reported: null, taken: 0 }],
};
const withApart = (kinds: AiUse["kinds"]): AiUse => ({
  ...NOTHING_SAID,
  kinds: [...kinds.map((one) => ({ ...one, in_statement: true })), APART],
});
const EMPTY = NOTHING_SAID.kinds.map((one) => ({ ...one, records: [] }));
const UNREAD: AiUse = { ...NOTHING_SAID, unread: ["we used a chat", "tool: another"] };
const PLACED: AiUse = {
  ...ALL_SAID,
  declaration: { ...DECLARED, reviewed: true },
  statement: { ...ALL_SAID.statement, placed_in: ["manuscript/statements.md"] },
};

const STATES: Record<string, (reached: typeof page) => Promise<unknown>> = {
  "while it is read": (to) => to(null),
  "where nothing is declared": (to) => to(),
  "where no record is there and no author": (to) =>
    to({
      ...NOTHING_SAID,
      authors: [],
      kinds: NOTHING_SAID.kinds.map((one) => ({ ...one, records: [] })),
    }),
  "where something is declared": (to) => to(ALL_SAID),
  "where the statement stands in the text": (to) => to(PLACED),
  "with an assistant's records, two of them not readable": (to) => to(LATER),
  "with a model that the statement does not name": (to) => to(withApart(NOTHING_SAID.kinds)),
  "with words that are no declaration": (to) => to(UNREAD),
  "with a declaration that says too little": (to) =>
    to({
      ...ALL_SAID,
      declaration: {
        ...{ declared_by: null, declared_on: null, reviewed: false },
        uses: [{ tool: null, provider: null, purpose: null, what: null }],
      },
    }),
  "where it cannot be read": async (to) => {
    const { ends } = await to(null);
    await ends(done(null, 2), "manuscript-guard: authors.yaml: bad\n");
  },
  "where it cannot be read again": async (to) => {
    const { ends, press } = await to();
    await press(words("ai_use.look"));
    await ends({ kind: "busy", command: "build", isElsewhere: false });
  },
  "where it waits for an agent's tool": async (to) => {
    const { jobs, press } = await to();
    await press(words("ai_use.look"));
    act(() => jobs.at(-1)?.say({ kind: "waiting", command: "bind" }));
    expect(screen.getByRole("status")).toHaveTextContent(words("run.waiting", { command: "bind" }));
  },
  "with everything still missing": async (to) => {
    const { answers, press } = await to();
    await answers("yes");
    await press(words(ASK));
  },
  "at the question": async (to) => {
    const { press, signs, user } = await to(PLACED);
    await press(words("ai_use.declared.change"));
    await press(words("ai_use.use.remove_for", { number: 1 }));
    await user.click(screen.getByRole("switch"));
    await signs();
    await press(words(ASK));
  },
  "at the question that takes words out": async (to) => {
    const { answers, press, signs } = await to(UNREAD);
    await answers("no");
    await signs();
    await press(words(ASK));
  },
  "once it is refused": async (to) => {
    const one = await to();
    await refused(one, NOTHING_SAID);
  },
  "where a text has the place of a statement that is not there": (to) =>
    to({ ...UNREAD, statement: { ...UNREAD.statement, placed_in: ["manuscript/main.md"] } }),
  "once it is declared, with more filled in since": async (to) => {
    const { answers, signs, press, ends } = await to();
    await answers("no");
    await signs();
    await press(words(ASK));
    await press(words(YES));
    await answers("yes");
    await ends(done());
    await ends(says(ALL_SAID));
  },
  "once it is declared": async (to) => {
    const { answers, signs, press, ends } = await to();
    await answers("no");
    await signs();
    await press(words(ASK));
    await press(words(YES));
    await ends(done());
    await ends(says(ALL_SAID));
  },
};

async function refused({ answers, signs, press, ends }: Page, after: AiUse) {
  await answers("no");
  await signs();
  await press(words(ASK));
  await press(words(YES));
  await ends(done(null, 2), "manuscript-guard: --as names nobody\n");
  await ends(says(after));
}

afterEach(() => i18n.changeLanguage("en"));

describe.each(Object.entries(STATES))("%s", (_, reach) => {
  test("can be used with a screen reader", async () => {
    await reach(page);
    const { violations } = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(violations.map((one) => [one.id, one.nodes.map((node) => node.html)])).toEqual([]);
  });

  test("says nothing that is not in the catalogue, but what the engine or the person said", async () => {
    await i18n.changeLanguage(INVENTED);
    await reach(page);
    expect(notTranslated(document.body)).toEqual([]);
  });
});

test("the records are listed under the engine's own kinds, and the kinds with none are named", async () => {
  await page();
  const records = part("ai_use.records.title");
  expect(records).toHaveTextContent("Readings of the manuscript");
  const [first] = within(records).getAllByRole("listitem");
  expect(first).toHaveTextContent("large-latest (mistral)");
  expect(first).toHaveTextContent("The model that answered: large-2611");
  expect(first).toHaveTextContent("2 wordings it suggested were taken into the text.");
  expect(first).toHaveTextContent("Day: 2026-12-01");
  expect(first).toHaveTextContent(READING.record);
  expect(records).toHaveTextContent("2 kinds of record with nothing in them");
  expect(records).toHaveTextContent("Readings of a figure");
  expect(records).not.toHaveTextContent(words("ai_use.records.none"));
});

test("a kind the app has never heard of is listed as any other", async () => {
  const kinds = [{ kind: "new", title: "Something new", did: "did it", records: [READING] }];
  await page({ ...NOTHING_SAID, kinds });
  expect(screen.getByRole("heading", { name: "Something new" })).toBeInTheDocument();
});

test("a model that the statement does not name is listed apart, and it is said why", async () => {
  await page(withApart(NOTHING_SAID.kinds));
  const apart = part("ai_use.records.apart");
  expect(apart).toHaveTextContent(words("ai_use.records.apart_says"));
  expect(apart).toHaveTextContent("Readings of the journal's instructions");
  expect(within(apart).getByRole("listitem")).toHaveTextContent("page-reader (mistral)");
  expect(apart).not.toHaveTextContent("large-latest");
  expect(screen.getAllByText("page-reader")).toHaveLength(1);
  // It is no kind with nothing in it, and the others are where they were.
  expect(part("ai_use.records.title")).toHaveTextContent("2 kinds of record with nothing in them");
  expect(screen.getByText("large-latest").closest("section")).not.toBe(apart);
});

test("a model that read the paper too is not said to have read nothing of it", async () => {
  const both = { ...APART, records: [{ ...READING, taken: 0 }] };
  await page({ ...NOTHING_SAID, kinds: [...NOTHING_SAID.kinds, both] });
  const apart = part("ai_use.records.apart");
  expect(apart).toHaveTextContent("large-latest (mistral)");
  expect(screen.getAllByText("large-latest")).toHaveLength(2);
  // What is said is of the work, since the statement names the model for the other.
  expect(apart).toHaveTextContent("Nothing of the paper was read for this");
  expect(apart).not.toHaveTextContent(/these models/i);
});

test("where such a model is all there is, none worked on the paper, and there is nothing to review", async () => {
  const { answers } = await page(withApart(EMPTY));
  expect(screen.getByText(words("ai_use.records.none_on_paper"))).toBeInTheDocument();
  expect(screen.queryByText(words("ai_use.records.none"))).toBeNull();
  await answers("no");
  expect(screen.queryByRole("switch")).toBeNull();
  await answers("yes");
  expect(screen.getByRole("switch")).toBeInTheDocument();
});

test("nothing is listed apart where the statement names every model on record", async () => {
  const { press, ends } = await page();
  const apart = () => screen.queryByRole("heading", { name: words("ai_use.records.apart") });
  expect(apart()).toBeNull();
  await press(words("ai_use.look"));
  await ends(says(withApart(NOTHING_SAID.kinds)));
  expect(apart()).toBeInTheDocument();
  await press(words("ai_use.look"));
  await ends(says({ ...NOTHING_SAID, kinds: [{ ...APART, records: [] }] }));
  expect(apart()).toBeNull();
  expect(screen.getByText(words("ai_use.records.none"))).toBeInTheDocument();
});

test("what came of an assistant's proposals is said, with each model that answered", async () => {
  await page(LATER);
  const item = screen.getByText("a-model").closest("li");
  expect(item).toHaveTextContent("The models that answered: a-model-1, a-model-2");
  expect(item).toHaveTextContent(
    "3 accepted as they were, 1 accepted in part, 2 accepted with changes by a person, 4 refused.",
  );
  expect(item).toHaveTextContent("For: editing the text, drafting the text");
  expect(item).toHaveTextContent("1 of those accepted may not be in the text yet.");
});

test("of several models that answered each is named, the one that was asked for too", async () => {
  const answered = (...names: string[]): AiUse => {
    const assistant = ASSISTED.assistant && { ...ASSISTED.assistant, answered: names };
    const records = [{ ...ASSISTED, assistant: assistant ?? null }];
    return { ...NOTHING_SAID, kinds: [{ kind: "new", title: "New", did: "did", records }] };
  };
  const { press, ends } = await page(answered("a-model", "a-model-mini"));
  const item = () => screen.getByText("a-model").closest("li");
  expect(item()).toHaveTextContent("The models that answered: a-model, a-model-mini");
  // Where it is the one that was asked for, there is nothing more to say.
  await press(words("ai_use.look"));
  await ends(says(answered("a-model")));
  expect(item()).not.toHaveTextContent(/answered:/);
  await press(words("ai_use.look"));
  await ends(says(answered("a-model-1")));
  expect(item()).toHaveTextContent("The model that answered: a-model-1");
});

test("a record that cannot be read is said, and one of a later engine is not called damaged", async () => {
  await page(LATER);
  const alert = screen.getByRole("alert");
  const [cut, later] = within(alert).getAllByRole("listitem");
  expect(cut).toHaveTextContent(/ai-use\/one\.yaml.*it is cut short/);
  expect(later).toHaveTextContent("a later version of the engine wrote it");
  expect(later).not.toHaveTextContent("schema 2");
  expect(part("ai_use.statement.title")).toHaveTextContent("a record cannot be read");
});

test("with no answer given yet, nothing is chosen for the author", async () => {
  await page();
  for (const one of screen.getAllByRole("radio")) expect(one).not.toBeChecked();
  expect(screen.getByRole("switch")).not.toBeChecked();
  expect(screen.getByRole("button", { name: /^Choose one.*Who declares this/ })).toBeVisible();
  expect(screen.getByText(words("ai_use.declared.nobody"))).toBeInTheDocument();
});

test("what is missing is said, and the first of it has the focus", async () => {
  const { answers, press, declares, field } = await page();
  await press(words(ASK));
  expect(question()).toBeNull();
  expect(screen.getAllByRole("radio")[0]).toHaveFocus();
  await answers("yes");
  await press(words(ASK));
  expect(field("ai_use.use.tool")).toHaveFocus();
  // Its name, its purpose, what it did, and who says so.
  expect(screen.getAllByText(words("wrong.missing"))).toHaveLength(4);
  expect(declares()).toHaveLength(0);
});

test("a use is declared as it was typed, on the author's yes and not before", async () => {
  const { answers, fills, signs, press, declares, ends } = await page();
  await answers("yes");
  await fills(CHAT);
  await signs("Blaise Sample");
  await press(words(ASK));
  const asked = question();
  expect(asked).toHaveAccessibleName("Declare this in the name of Blaise Sample?");
  expect(asked).toHaveTextContent(`${CHAT.tool} (${CHAT.provider})`);
  expect(asked).toHaveTextContent("For: editing the text");
  expect(asked).toHaveTextContent(CHAT.what);
  // What the engine says of the act itself.
  expect(asked).toHaveTextContent("Only that person can say so.");
  expect(asked).not.toHaveTextContent(words("ai_use.reviewed.is"));
  expect(declares()).toHaveLength(0);
  await press(words(YES));
  expect(declares().map(({ job }) => job)).toEqual([
    {
      command: "declare",
      values: {
        ...{ subject: "ai-use", as_: "Blaise Sample", agreed: NOTHING_SAID.fingerprint },
        ...{ tool: [CHAT.tool], provider: [CHAT.provider] },
        ...{ purpose: [CHAT.purpose], what: [CHAT.what] },
      },
      folder: ROOT,
    },
  ]);
  await ends(done());
  await ends(says(ALL_SAID));
  expect(screen.getByText(words("ai_use.written"))).toBeInTheDocument();
  expect(screen.queryByRole("radio")).toBeNull();
  expect(screen.getByRole("heading", { name: words("ai_use.declared.title") })).toHaveFocus();
});

test("what is filled in while it is written stays, and the page says that it is not declared", async () => {
  const { answers, signs, press, fills, field, ends } = await page();
  await answers("no");
  await signs();
  await press(words(ASK));
  await press(words(YES));
  await answers("yes");
  await fills(CHAT);
  await ends(done());
  await ends(says(ALL_SAID));
  expect(field("ai_use.use.tool")).toHaveValue(CHAT.tool);
  expect(screen.getByText(words("ai_use.written_but"))).toBeInTheDocument();
  expect(screen.queryByText(words("ai_use.written"))).toBeNull();
});

test("while it is written, nobody can leave it as it is", async () => {
  const { press, answers, signs, ends } = await page(ALL_SAID);
  await press(words("ai_use.declared.change"));
  await answers("no");
  await signs();
  await press(words(ASK));
  await press(words(YES));
  const leaves = screen.getByRole("button", { name: words("ai_use.declared.keep") });
  expect(leaves).toHaveAttribute("aria-disabled", "true");
  await press(words("ai_use.declared.keep"));
  await ends(done(null, 2), "manuscript-guard: --as names nobody\n");
  await ends(says(ALL_SAID));
  expect(screen.getByRole("alert")).toHaveTextContent("--as names nobody");
});

test("a no to the question declares nothing, and keeps what was filled in", async () => {
  const { answers, fills, signs, press, declares, field, user } = await page();
  await answers("yes");
  await fills(CHAT);
  await signs();
  await press(words(ASK));
  await press(words("ask.no"));
  expect(question()).toBeNull();
  await press(words(ASK));
  await user.keyboard("{Escape}");
  expect(question()).toBeNull();
  expect(declares()).toHaveLength(0);
  expect(field("ai_use.use.tool")).toHaveValue(CHAT.tool);
});

test("the authors' responsibility is declared only where the box is ticked", async () => {
  const { answers, signs, press, declares, user } = await page();
  await answers("no");
  await signs();
  await user.click(screen.getByRole("switch"));
  await press(words(ASK));
  expect(question()).toHaveTextContent(words("ai_use.reviewed.is"));
  expect(question()).toHaveTextContent(words("ai_use.declared.none"));
  await press(words(YES));
  expect(declares()[0]?.job.values).toMatchObject({ none: true, reviewed: true });
});

test("what is declared is shown, and changed only once the person asks for that", async () => {
  const { press, declares } = await page(PLACED);
  const declared = part("ai_use.declared.title");
  expect(declared).toHaveTextContent("Declared by: Ada Example");
  expect(declared).toHaveTextContent("Day: 2026-12-20");
  expect(declared).toHaveTextContent(HELPER.what);
  expect(declared).toHaveTextContent(words("ai_use.reviewed.is"));
  expect(declared).not.toHaveTextContent(words("ai_use.declared.nobody"));
  expect(screen.queryByRole("radio")).toBeNull();
  await press(words("ai_use.declared.change"));
  expect(tools()).toHaveLength(2);
  expect(screen.getByRole("radio", { name: "Yes" })).toBeChecked();
  // The responsibility is a person's word each time, so it is not ticked for them.
  expect(screen.getByRole("switch")).not.toBeChecked();
  expect(screen.getByText(/^The statement says this only if/)).toHaveTextContent("declared now");
  await press(words("ai_use.declared.keep"));
  expect(screen.queryByRole("radio")).toBeNull();
  expect(declares()).toHaveLength(0);
});

test("what a new declaration takes out is said before the yes", async () => {
  const { press, signs, declares } = await page(PLACED);
  await press(words("ai_use.declared.change"));
  await press(words("ai_use.use.remove_for", { number: 2 }));
  expect(screen.getByRole("button", { name: words("ai_use.use.add") })).toHaveFocus();
  await signs();
  await press(words(ASK));
  const gone = screen.getByText(words("ai_use.question.gone")).parentElement;
  expect(gone).toHaveTextContent(HELPER.what);
  expect(gone).toHaveTextContent(words("ai_use.reviewed.is"));
  expect(gone).not.toHaveTextContent(CHAT.what);
  await press(words(YES));
  expect(declares()[0]?.job.values).toMatchObject({ tool: [CHAT.tool], replace: true });
});

test("who declares after another is told that their name takes the other's place", async () => {
  const { press, signs } = await page(ALL_SAID);
  await press(words("ai_use.declared.change"));
  await signs("Blaise Sample");
  await press(words(ASK));
  const gone = screen.getByText(words("ai_use.question.gone")).parentElement;
  expect(gone).toHaveTextContent("The name of the author who declared before: Ada Example");
  expect(gone).not.toHaveTextContent(CHAT.what);
});

test("words that are no declaration are shown, never beside that nobody declared", async () => {
  const { answers, signs, press, declares } = await page(UNREAD);
  const declared = part("ai_use.declared.title");
  for (const one of UNREAD.unread) expect(declared).toHaveTextContent(one);
  expect(declared).not.toHaveTextContent(words("ai_use.declared.nobody"));
  await answers("no");
  await signs();
  await press(words(ASK));
  const gone = screen.getByText(words("ai_use.question.gone")).parentElement;
  for (const one of UNREAD.unread) expect(gone).toHaveTextContent(one);
  await press(words(YES));
  expect(declares()[0]?.job.values).toMatchObject({ none: true, replace: true });
});

test("another tool is added with the focus in its name", async () => {
  const { answers, press, field } = await page();
  await answers("yes");
  await press(words("ai_use.use.add"));
  expect(tools()).toHaveLength(2);
  expect(field("ai_use.use.tool", tools()[1])).toHaveFocus();
});

test("one that is refused says why, and what was filled in is still there", async () => {
  const one = await page();
  await refused(one, NOTHING_SAID);
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent(words("ai_use.refused.engine"));
  expect(alert).toHaveTextContent("--as names nobody");
  expect(screen.getByRole("radio", { name: "No" })).toBeChecked();
  expect(screen.queryByText(words("ai_use.written"))).toBeNull();
});

test("one refused since the paper is another by then says that, beside what is declared now", async () => {
  const one = await page();
  await refused(one, ALL_SAID);
  expect(screen.getByRole("alert")).toHaveTextContent(words("ai_use.refused.changed"));
  expect(part("ai_use.declared.title")).toHaveTextContent(HELPER.what);
  // The next yes takes out what somebody else declared meanwhile, and says so.
  await one.press(words(ASK));
  expect(question()).toHaveTextContent(words("ai_use.question.gone"));
  expect(question()).toHaveTextContent(HELPER.what);
});

test("what the question shows is what is declared, whatever the page has read since", async () => {
  const { answers, signs, press, declares, open, ends } = await page();
  await answers("no");
  await signs();
  await press(words(ASK));
  await act(async () => open.becomes({ changes: 1 }));
  await ends(says(ALL_SAID));
  expect(question()).not.toHaveTextContent(HELPER.what);
  await press(words(YES));
  // On what was shown then, which the engine refuses if it is not so any more.
  expect(declares()[0]?.job.values).toMatchObject({ agreed: NOTHING_SAID.fingerprint });
  expect(declares()[0]?.job.values).not.toHaveProperty("replace");
});

test("the statement is shown as the paper prints it, with a way to put it in the text", async () => {
  const { press, write } = await page(ALL_SAID);
  const statement = part("ai_use.statement.title");
  expect(within(statement).getByText(STATEMENT)).toHaveAttribute("lang", "en");
  expect(statement).toHaveTextContent("{{statement.ai_use}}");
  await press(words("ai_use.statement.write"));
  expect(write.mock.calls).toEqual([["{{statement.ai_use}}"]]);
});

test("a statement that stands in the text is said to, with nothing more to do", async () => {
  await page(PLACED);
  const statement = part("ai_use.statement.title");
  expect(statement).toHaveTextContent("manuscript/statements.md");
  expect(statement).not.toHaveTextContent("{{statement.ai_use}}");
  expect(screen.queryByRole("button", { name: words("ai_use.statement.write") })).toBeNull();
});

test("with no statement, a text that has its place is not said to print it", async () => {
  const placed = { ...NOTHING_SAID.statement, placed_in: ["manuscript/statements.md"] };
  await page({ ...NOTHING_SAID, statement: placed });
  const statement = part("ai_use.statement.title");
  expect(statement).toHaveTextContent("manuscript/statements.md");
  expect(statement).toHaveTextContent(words("ai_use.statement.place"));
  expect(statement).not.toHaveTextContent(words("ai_use.statement.placed"));
});

test("where nobody declared, the reason sends nobody to a terminal", async () => {
  await page();
  const statement = part("ai_use.statement.title");
  expect(statement).toHaveTextContent(words("ai_use.statement.undeclared"));
  expect(statement).not.toHaveTextContent("ai_use`");
  expect(statement).not.toHaveTextContent("{{statement.ai_use}}");
});

test("where authors.yaml names nobody, there is no form", async () => {
  await page({ ...NOTHING_SAID, authors: [] });
  expect(screen.getByText(words("ai_use.declared.no_authors"))).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: words(ASK) })).toBeNull();
});

test("what cannot be read again is said, and what stands below is said to be old", async () => {
  const { press, ends } = await page();
  await press(words("ai_use.look"));
  expect(screen.getByRole("status")).toHaveTextContent(words("ai_use.doing.reading"));
  await ends(done(null, 2), "manuscript-guard: authors.yaml: bad\n");
  expect(screen.getByRole("alert")).toHaveTextContent("authors.yaml: bad");
  expect(screen.getByText(words("project.old"))).toBeInTheDocument();
  expect(screen.getByText(READING.record)).toBeInTheDocument();
});

test("what is filled in is there when the person comes back to the page", async () => {
  const { answers, fills, again, field, ends } = await page();
  await answers("yes");
  await fills(CHAT);
  again();
  await ends(says(NOTHING_SAID));
  expect(field("ai_use.use.what")).toHaveValue(CHAT.what);
});
