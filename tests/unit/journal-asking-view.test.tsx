// What the page of the journal's rules shows of a model that proposes them: what it would be sent before
// anything goes, a question before it does, how it went, and each proposal beside its rule, with the words
// of the page and the model that said so.

import "vscode-jsonrpc/node";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { Outcome } from "../../src/engine/client.ts";
import { i18n } from "../../src/i18n/index.ts";
import { JournalLine } from "../../src/journal/JournalLine.tsx";
import { JournalScreen } from "../../src/journal/JournalScreen.tsx";
import { Journals } from "../../src/journal/journal.ts";
import { done, engine, project, ROOT, settled } from "../support/ai-use.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import {
  ABSTRACT,
  JOURNAL_COMMAND,
  open,
  PAGE,
  refuses,
  SAVED,
  says,
  stated,
  told,
} from "../support/journal.ts";
import {
  ANSWER,
  FEWER,
  LETTER,
  LISTED,
  MODEL,
  NOBODY_KNOWS,
  PAGES_SENDING,
  proposal,
  providersWith,
  reading,
  TABLES,
} from "../support/journal-proposals.ts";

const words = (key: string, given = {}) => i18n.t(key as "name", given);
const LONGEST = "The most words in the abstract";
const PROPOSED = open("limits.tables", { state: "proposed", proposals: [TABLES] });
const RULES = [{ ...ABSTRACT, proposals: [FEWER] }, PROPOSED, open("limits.figures")];
const WITH = { readings: [reading()], proposed_manual: [LETTER] };

/** The page, with an engine that says `json`, and what a person does on it. */
async function page(json: object = told(), { line = false, key = true } = {}) {
  const one = engine();
  const paper = project();
  const { keys, providers } = providersWith({ key });
  const rules = new Journals(one.turns, providers).of(ROOT);
  const given = { rules, providers, project: paper, open: () => {}, back: () => {} };
  const shown = render(
    line ? (
      <JournalLine rules={rules} project={paper} go={() => {}} />
    ) : (
      <JournalScreen {...given} tool={JOURNAL_COMMAND} />
    ),
  );
  const ends = (how: Outcome, said?: string) =>
    act(async () => {
      await settled();
      await one.ends(how, said);
      await settled();
    });
  await ends(says(json));
  const user = userEvent.setup();
  const press = (name: string | RegExp) => user.click(screen.getByRole("button", { name }));
  const named = (name: string) =>
    user.type(screen.getByRole("textbox", { name: words("journal.who.label") }), name);
  /** Chooses the model that the paper has, and has the engine say what it would be sent. */
  const looks = async (change: object = {}) => {
    await press(words("journal.ask.open"));
    await ends(done(LISTED));
    await press(words("assistant.choose.use_for", { model: MODEL }));
    await press(words("panel.look"));
    await ends(done({ ...PAGES_SENDING, ...change }));
  };
  const sends = async () => {
    await looks();
    await press(words("journal.ask.send"));
    await press(words("ask_panel.yes"));
  };
  return { ...one, ...shown, rules, keys, providers, user, press, named, ends, looks, sends };
}
function row(name: string): HTMLElement {
  const found = screen
    .getAllByRole("heading", { level: 3, name: new RegExp(`^${name}`), hidden: true })[0]
    ?.closest("li");
  if (!found) throw new Error(`no rule ${name}`);
  return found;
}
const asked = () => screen.getByRole("group", { name: words("journal.ask.now") });
const sendButton = () => screen.getByRole("button", { name: words("journal.ask.send") });

describe("before anything is sent", () => {
  test("the page says what would go, and nothing of it is asked for until somebody wants it", async () => {
    const { jobs } = await page();
    expect(screen.getByText(words("journal.ask.nothing_of_paper"))).toBeInTheDocument();
    expect(jobs).toHaveLength(1);
  });

  test("no model is offered where no page is saved here, since there is nothing to read", async () => {
    await page(told(undefined, { pages: [{ ...SAVED, sha256: null, lines: null }] }));
    expect(screen.getByText(words("journal.ask.no_pages"))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: words("journal.ask.open") })).toBeNull();
  });

  test("the paper's own models are offered, and another", async () => {
    const { press, ends, jobs } = await page();
    await press(words("journal.ask.open"));
    expect(screen.getByRole("heading", { name: words("journal.ask.which") })).toHaveFocus();
    expect(jobs.at(-1)?.job.command).toBe("review");
    await ends(done(LISTED));
    expect(screen.getByText(MODEL).closest("li")).toHaveTextContent(words("terms.trains.depends"));
    expect(screen.getByText(words("assistant.choose.another"))).toBeInTheDocument();
  });

  test("the person is told what is missing: the model, or the type of article", async () => {
    const { press, ends, user, jobs } = await page();
    await press(words("journal.ask.open"));
    await ends(done(LISTED));
    const { length } = jobs;
    const field = screen.getByRole("textbox", { name: words("journal.ask.article.label") });
    expect(field).toHaveValue("Original research");
    await user.clear(field);
    await press(words("panel.look"));
    expect(screen.getByText(words("journal.ask.no_model"))).toBeInTheDocument();
    expect(field).toBeInvalid();
    expect(jobs).toHaveLength(length);
  });

  test("what would go is shown whole: the pages, the type, to whom, how much and on what terms", async () => {
    const { looks } = await page();
    await looks({ custodian: true });
    const shown = asked();
    expect(shown).toHaveFocus();
    for (const part of [
      ...[PAGE, "Original research", MODEL, "api.mistral.ai", "at the provider's servers"],
      ...[
        "the text of the journal's stored pages",
        "the manuscript",
        "build\\journal\\as-text.txt",
      ],
      ...["An answer has at most 16,000 tokens.", words("journal.ask.custodian")],
      ...[words("panel.price"), /About 37 kB, which is about 9,100 tokens/],
    ]) {
      expect(shown).toHaveTextContent(part);
    }
    expect(shown).toHaveTextContent(words("terms.trains.depends"));
    expect(sendButton()).not.toHaveAttribute("aria-disabled", "true");
  });

  test("somebody who types their name meanwhile is left there", async () => {
    const { press, ends, named } = await page();
    await press(words("journal.ask.open"));
    await ends(done(LISTED));
    await press(words("assistant.choose.use_for", { model: MODEL }));
    await press(words("panel.look"));
    await named("Ada");
    await ends(done(PAGES_SENDING));
    expect(screen.getByRole("textbox", { name: words("journal.who.label") })).toHaveFocus();
  });

  test("it cannot be sent without the key, which can be added there", async () => {
    const { looks, keys } = await page(told(), { key: false });
    await looks();
    expect(asked()).toHaveTextContent(`${words("panel.keyless")} Mistral`);
    expect(sendButton()).toHaveAttribute("aria-disabled", "true");
    expect(keys.asked).toContain("held");
  });

  test.each([
    ["it was answered already", { on_file: ANSWER, fingerprint: null }, ANSWER],
    ["the engine would stop", { stops: ["the folder is confidential"] }, "confidential"],
    ["the paper names another since", { journal: "another" }, words("journal.ask.of_another")],
  ])("it cannot be sent where %s, and the page says so", async (_what, change, why) => {
    const { looks, press } = await page();
    await looks(change);
    expect(asked()).toHaveTextContent(why);
    await press(words("journal.ask.send"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  test("where nobody knows where the model runs, it is not said to stay here", async () => {
    const { looks } = await page();
    await looks({ to: NOBODY_KNOWS, stops: ["Ollama did not say"] });
    expect(asked()).toHaveTextContent(words("panel.unsure"));
    expect(asked()).toHaveTextContent(words("panel.may_read", { who: "Elsewhere" }));
    expect(asked()).not.toHaveTextContent(words("panel.price"));
  });

  test("whoever a paper adds is said to be unknown to the engine", async () => {
    const { looks } = await page();
    const to = { ...PAGES_SENDING.to, provider: "lab", builtin: false, terms: null };
    await looks({ to, model: "lab/a-model" });
    expect(asked()).toHaveTextContent(words("panel.added_key"));
    expect(asked()).toHaveTextContent(words("panel.price_added"));
  });

  test("why the engine cannot say what would go is said, and nothing can be sent", async () => {
    const { press, ends } = await page();
    await press(words("journal.ask.open"));
    await ends(done(LISTED));
    await press(words("assistant.choose.use_for", { model: MODEL }));
    await press(words("panel.look"));
    await ends(refuses("article-type", "no stored page says it"));
    expect(asked()).toHaveTextContent("no stored page says it");
    expect(asked()).toHaveFocus();
    expect(screen.queryByRole("button", { name: words("journal.ask.send") })).toBeNull();
  });
});

describe("the question", () => {
  test("names the pages, the model and where it goes, and nothing goes without a yes", async () => {
    const { looks, press, jobs } = await page();
    await looks();
    const { length } = jobs;
    await press(words("journal.ask.send"));
    const question = screen.getByRole("alertdialog");
    for (const part of [PAGE, "Original research", MODEL, "api.mistral.ai", "Mistral"]) {
      expect(question).toHaveTextContent(part);
    }
    expect(question).toHaveTextContent(words("journal.ask.back"));
    // What the provider does with a text is said where the person decides.
    expect(question).toHaveTextContent(String(PAGES_SENDING.to.terms?.trained));
    expect(question).not.toHaveTextContent(words("ask_panel.no_terms"));
    await press(words("ask.no"));
    expect(jobs).toHaveLength(length);
    expect(sendButton()).toBeInTheDocument();
  });

  test("with a yes it goes, it can be stopped, and no rule can be written meanwhile", async () => {
    const { sends, press, jobs, named } = await page();
    await named("Ada");
    await sends();
    expect(jobs.at(-1)?.job.values).toMatchObject({ yes: true, agreed: PAGES_SENDING.fingerprint });
    expect(asked()).toHaveTextContent(words("journal.ask.sending"));
    const { length } = jobs;
    await press(`Confirm, as Ada: ${LONGEST}`);
    await press(words("journal.again"));
    expect(jobs).toHaveLength(length);
    await press(words("run.stop"));
    expect(jobs.at(-1)?.isStopped).toBe(true);
    expect(asked()).toHaveTextContent(words("run.ending"));
  });
});

describe("how it went is said:", () => {
  const ending = async (outcome: Outcome) => {
    const all = await page();
    await all.sends();
    await all.ends(outcome);
    return all;
  };
  test.each([
    [
      "it is kept",
      says(told(RULES, { ...WITH, wrote: [{ what: "reading", path: ANSWER }] })),
      "kept",
    ],
    ["somebody else had asked the same", says(told(RULES, WITH)), "had"],
    ["it was asked for nothing", refuses("no-answer", "it is no list"), "unkept"],
    ["nobody knows", refuses("unexpected", "OSError"), "not"],
    ["it was stopped", { kind: "stopped" }, "stopped"],
    ["the engine ended", { kind: "lost" }, "lost"],
    ["it took too long", { kind: "late" }, "not"],
  ] as [string, Outcome, string][])("%s", async (_what, outcome, how) => {
    await ending(outcome);
    expect(asked()).toHaveTextContent(words(`journal.ask.${how}`));
  });

  test.each([
    ["the engine would not", refuses("not-sent", "a page changed"), "panel.unsent"],
    [
      "the paper is worked in",
      { kind: "busy", command: "build", isElsewhere: false },
      "panel.unsent",
    ],
    ["it had not begun", { kind: "stopped", isUnbegun: true }, "panel.unbegun"],
  ] as [string, Outcome, string][])("nothing was sent, since %s", async (_what, outcome, how) => {
    await ending(outcome);
    expect(asked()).toHaveTextContent(words(how));
    expect(asked()).not.toHaveTextContent(words("journal.ask.stopped"));
  });
});

describe("what a model proposes", () => {
  test("stands apart from the rules that the paper is held to, and is counted so", async () => {
    await page(told(RULES, WITH));
    const title = screen.getByRole("heading", { name: words("journal.proposed.title") });
    const apart = title.closest("section") as HTMLElement;
    expect(within(apart).getByText(/^The most tables/)).toBeInTheDocument();
    expect(within(apart).queryByText(new RegExp(`^${LONGEST}`))).toBeNull();
    expect(screen.getByText(/A model proposes 1 more/)).toBeInTheDocument();
    // It is not among those to look for.
    expect(screen.getByText(words("journal.silent.left", { count: 1 }))).toBeInTheDocument();
    expect(screen.getAllByText(/^The most tables$/)).toHaveLength(1);
  });

  test("is shown with its value, the words of the page, and which model said so for what", async () => {
    await page(told(RULES, WITH));
    const shown = row("The most tables");
    expect(shown.querySelector(".rule-value")).toHaveTextContent("4");
    expect(shown.querySelector("mark")).toHaveTextContent(TABLES.quote);
    expect(shown).toHaveTextContent(`Line 12 of ${PAGE}`);
    expect(shown).toHaveTextContent(
      /Proposed by: mistral\/large-latest on January 2, 2027\. .*Original research/,
    );
    expect(shown).not.toHaveTextContent(words("journal.read.old"));
  });

  test("beside a rule that the project has is told from it by its button", async () => {
    const { named, press, jobs, ends } = await page(told(RULES, WITH));
    await named("Ada");
    await press(`Confirm the proposal, as Ada: ${LONGEST}`);
    await ends(says(told(RULES, WITH)));
    expect(jobs.at(-1)?.job.values).toEqual({
      ...{ confirm: "limits.abstract_words", as_: "Ada", agreed: FEWER.sha256, json: true },
    });
    await ends(says(told([{ ...ABSTRACT, value: 250, state: "confirmed" }], WITH)));
    await waitFor(() => expect(row(LONGEST)).toHaveTextContent(words("journal.went.confirm")));
  });

  test("is confirmed in nobody's name by nobody", async () => {
    const { press, jobs } = await page(told(RULES, WITH));
    const { length } = jobs;
    await press("Confirm the proposal: The most tables");
    expect(jobs).toHaveLength(length);
    expect(screen.getByRole("textbox", { name: words("journal.who.label") })).toHaveFocus();
  });

  test("says what a yes takes out of the rule that is there", async () => {
    const more = proposal({ id: "highlights", items_max: 5 }, "At most five highlights.", {
      left_out: ["items_min=3", "later=a=b"],
    });
    const box = stated("boxes.highlights", { items_min: 3 }, "3 points", { proposals: [more] });
    await page(told([box], WITH));
    const warned = within(row("Highlights")).getByText(words("journal.proposed.left_out"));
    expect(warned.parentElement).toHaveTextContent(/The fewest points\s*3\s*later\s*a=b$/);
  });

  test("of one rule by several models is told apart", async () => {
    const other = { ...TABLES, value: 6, sha256: "8".repeat(64), readings: ["another.yaml"] };
    const both = { ...PROPOSED, proposals: [TABLES, other] };
    const readings = [reading(), reading({ path: "another.yaml", reader: "lab/b", old: true })];
    const { named, press, jobs, ends } = await page(told([both], { readings }));
    await named("Ada");
    expect(row("The most tables")).toHaveTextContent(/lab\/b .*The pages have changed since/);
    await press("Confirm the proposal, as Ada: The most tables, proposal 2");
    await ends(says(told([both], { readings })));
    expect(jobs.at(-1)?.job.values).toMatchObject({ agreed: other.sha256 });
  });

  test("can be changed first, from what is proposed", async () => {
    const { named, press, user, jobs, ends } = await page(told(RULES, WITH));
    await named("Ada");
    await press("Change it first: The most tables");
    const form = row("The most tables");
    const value = within(form).getByRole("textbox", { name: words("journal.field.value") });
    expect(value).toHaveValue("4");
    await user.clear(value);
    await user.type(value, "3");
    await press(/^Write the rule, as Ada/);
    await ends(says(told(RULES, WITH)));
    expect(jobs.at(-1)?.job.values).toEqual({
      ...{ confirm: "limits.tables", as_: "Ada", value: ["3"], quote: TABLES.quote, json: true },
    });
  });

  test("can be turned down: the pages have no such rule", async () => {
    const { press } = await page(told(RULES, WITH));
    await press("The pages have no such rule: The most tables");
    expect(row("The most tables")).toHaveTextContent(words("journal.none.says"));
  });

  test("of what no check reads is added in the model's words", async () => {
    const { named, press, jobs, ends } = await page(told(RULES, { ...WITH, manual: [] }));
    await named("Ada");
    const title = words("journal.by_hand.title");
    expect(screen.getByText("a letter of one page").closest("[data-from]")).toHaveAttribute(
      ...["data-from", "model"],
    );
    await press(`Add it, as Ada: ${title}`);
    await ends(says(told(RULES, { ...WITH, manual: [] })));
    expect(jobs.at(-1)?.job.values).toMatchObject({ confirm: "manual", quote: LETTER.quote });
    await ends(says(told(RULES, { ...WITH, proposed_manual: [] })));
    expect(screen.getByRole("heading", { name: title })).toHaveFocus();
  });

  test("is not on the line as a rule that is held to, and is said there", async () => {
    await page(told([PROPOSED]), { line: true });
    expect(screen.getByText(/A model proposes 1 more/)).toBeInTheDocument();
  });
});

describe("what models have answered", () => {
  test("is listed with what the engine refused, by why", async () => {
    const refused = [
      { why: "not-there", says: "gives words that are on no stored page", times: 2 },
      { why: "no-number", says: "gives words that do not say its number", times: 1 },
    ];
    const { user } = await page(told(RULES, { readings: [reading({ refused })] }));
    const title = screen.getByRole("heading", { name: words("journal.read.title") });
    const list = title.closest("section") as HTMLElement;
    expect(list).toHaveTextContent("2 of its rules say what the pages say.");
    await user.click(within(list).getByText(/^3 more do not/));
    expect(list).toHaveTextContent("2 of them: gives words that are on no stored page");
  });

  test("is said to be unreadable where it is, with why, and as nothing where there is none", async () => {
    const unread = reading({ why_unread: "it is no YAML", reader: null, proposals: 0 });
    await page(told(RULES, { readings: [unread] }));
    expect(screen.getByText(new RegExp(ANSWER))).toHaveTextContent("it is no YAML");
  });

  test("is not there before there is one", async () => {
    await page();
    expect(screen.queryByText(words("journal.read.title"))).toBeNull();
  });
});

describe("the page", () => {
  const language = i18n.language;
  afterEach(() => i18n.changeLanguage(language));

  test("with a question open and with proposals has nothing that axe finds", async () => {
    const { looks, press, container } = await page(told(RULES, WITH));
    await looks();
    expect((await axe.run(container)).violations).toEqual([]);
    await press(words("journal.ask.send"));
    expect((await axe.run(screen.getByRole("alertdialog"))).violations).toEqual([]);
  });

  test("has no words of its own outside the file of words", async () => {
    await act(() => i18n.changeLanguage(INVENTED));
    vi.spyOn(console, "error");
    const { looks } = await page(told(RULES, WITH));
    await looks({ custodian: true, stops: ["no"], on_file: ANSWER });
    expect(notTranslated(document.body)).toEqual([]);
  });
});
