// The page of the journal's rules and its line in "Send it": what each rule is shown with, that each word
// is a press of its own in the name of whoever says it, and where the focus goes.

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
import { engine, project, ROOT, settled } from "../support/ai-use.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import {
  ABSTRACT,
  CONFIRMED,
  ENGLISH,
  FIGURES,
  JOURNAL_COMMAND,
  NO_FIGURES,
  NO_JOURNAL,
  NO_PROFILE,
  open,
  PAGE,
  place,
  RULES,
  refuses,
  SAVED,
  says,
  stated,
  told,
  UNREAD,
  word,
} from "../support/journal.ts";

const words = (key: string, given = {}) => i18n.t(key as "name", given);
const LONGEST = "The most words in the abstract";

/** The page, with an engine that says `json`, and what a person does on it. */
async function page(json: object | null = told(), { line = false } = {}) {
  const one = engine();
  const paper = project();
  const rules = new Journals(one.turns).of(ROOT);
  const leads = vi.fn();
  render(
    line ? (
      <JournalLine rules={rules} project={paper} go={leads} />
    ) : (
      <JournalScreen
        {...{ rules, project: paper, open: leads, tool: JOURNAL_COMMAND }}
        back={() => {}}
      />
    ),
  );
  const ends = (how: Outcome, said?: string) =>
    act(async () => {
      await settled();
      await one.ends(how, said);
    });
  if (json) await ends(says(json));
  const user = userEvent.setup();
  const press = (name: string | RegExp) => user.click(button(name));
  const named = (name: string) =>
    user.type(screen.getByRole("textbox", { name: words("journal.who.label") }), name);
  const given = () => one.jobs.at(-1)?.job.values;
  return { ...one, paper, rules, leads, user, press, named, ends, given };
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
/** What is shown of a rule. */
function row(name: string): HTMLElement {
  const found = screen
    .getAllByRole("heading", { level: 3, name: new RegExp(`^${name}`), hidden: true })[0]
    ?.closest("li");
  if (!found) throw new Error(`no rule ${name}`);
  return found;
}
/** Opens a part of what the project has no rule of. */
const opens = (user: ReturnType<typeof userEvent.setup>, part: string) =>
  user.click(screen.getByText(words(`journal.parts.${part}`)));

describe("a rule is shown", () => {
  test("with its value, the words it was read from, and the page around them", async () => {
    await page();
    const shown = row(LONGEST);
    expect(shown).toHaveTextContent("To confirm");
    expect(shown.querySelector(".rule-value")).toHaveTextContent("300");
    expect(shown.querySelector("mark")).toHaveTextContent("Abstracts should not exceed 300 words.");
    expect(within(shown).getByText(/Cite no more than 50/)).toHaveTextContent(/^Original research/);
    expect(shown).toHaveTextContent(`Line 9 of ${PAGE}`);
  });

  test("with who confirmed it and when, and whether that still counts", async () => {
    const moved = word("confirmed", "Cleo Third", { stands: false });
    await page(told([ENGLISH, { ...CONFIRMED, state: "unconfirmed", person: moved }]));
    expect(row("The English")).toHaveTextContent("Blaise Sample confirmed it on January 2, 2027.");
    expect(row("The English")).not.toHaveTextContent(/no longer counts/);
    expect(row(LONGEST)).toHaveTextContent(/Cleo Third confirmed it on .*no longer counts/);
  });

  test("whole, where it has several parts", async () => {
    const style = { style_name: "Vancouver", numbered: true };
    const box = { id: "highlights", heading: "^highlights$", items_max: 5, later: [1, { a: 2 }] };
    const ethics = { id: "ethics", pattern: "(?im)^#+ ethics", why: "It needs one." };
    await page(
      told([
        stated("references", style, "Cite in the Vancouver style"),
        stated("boxes.highlights", box, "Highlights are at most 5 points"),
        stated("required_statements.ethics", ethics, "State the ethical approval"),
      ]),
    );
    expect(row("The style")).toHaveTextContent(/The name of the style\s*Vancouver/);
    expect(row("The style")).toHaveTextContent(/How the references are cited\s*By number/);
    expect(row("Highlights")).toHaveTextContent(/Its heading\s*highlights/);
    expect(row("Highlights")).toHaveTextContent(/The most points\s*5/);
    expect(row("Highlights")).toHaveTextContent("later");
    expect(row("A statement of the ethical")).toHaveTextContent("It needs one.");
    expect(row("A statement of the ethical")).toHaveTextContent("(?im)^#+ ethics");
  });

  test("with the other places its words are in, where there are more", async () => {
    const places = [
      place("Abstracts should not exceed 300 words."),
      { ...place("Abstracts should not exceed 300 words.", 70), before: "Letters\n\n" },
    ];
    const { user } = await page(told([{ ...ABSTRACT, places, times: 7 }]));
    const shown = row(LONGEST);
    await user.click(within(shown).getByText(/^It is on the pages 7 times/));
    expect(shown).toHaveTextContent("Line 70 of");
    expect(shown).toHaveTextContent("Letters");
  });

  test("that no check reads, and that the engine asks nobody about, apart and with no button", async () => {
    await page(told([stated("figures.later", 4, "Four of them", { asked: false, state: null })]));
    expect(screen.getByText("cover letter").closest("li")).toHaveTextContent(
      /no more than one page/,
    );
    expect(screen.getByText("figures.later").closest("li")).toHaveTextContent("Four of them");
    for (const name of ["cover letter", "figures.later"]) {
      const shown = screen.getByText(name).closest("li") as HTMLElement;
      expect(within(shown).queryAllByRole("button", { hidden: true })).toEqual([]);
    }
  });

  test("by its name to the engine, where the app has no words for it", async () => {
    await page(told([stated("limits.later", 4, "Four of them"), open("figures.later")]));
    expect(screen.getByText("limits.later").closest("li")).toHaveTextContent("Four of them");
    expect(screen.getByText("figures.later")).toBeInTheDocument();
  });

  test("and what a model proposes is said to be there, and not shown", async () => {
    const proposed = { proposals: [{ value: 4 }] };
    await page(
      told([open("limits.tables", { ...proposed, state: "proposed" })], {
        proposed_manual: [{}],
      }),
    );
    expect(row("The most tables")).toHaveTextContent(/A model proposes 1 value/);
    expect(screen.getByText(words("journal.by_hand.proposed"))).toBeInTheDocument();
  });
});

describe("a person says", () => {
  test("nothing before they give their name, and the focus goes there", async () => {
    const { press, jobs } = await page();
    const { length } = jobs;
    await press(`Confirm: ${LONGEST}`);
    expect(jobs).toHaveLength(length);
    const field = screen.getByRole("textbox", { name: words("journal.who.label") });
    expect(field).toHaveFocus();
    expect(field).toBeInvalid();
  });

  test("that a rule is the journal's, in the name that the button says", async () => {
    const { press, named, ends, given } = await page();
    await named("Ada Example");
    await press(`Confirm, as Ada Example: ${LONGEST}`);
    expect(row(LONGEST)).toHaveTextContent(words("journal.doing.writing"));
    await ends(says(told()));
    expect(given()).toMatchObject({ confirm: "limits.abstract_words", as_: "Ada Example" });
    await ends(says(told([CONFIRMED, ...RULES.slice(1)])));
    const shown = row(LONGEST);
    expect(shown).toHaveTextContent(words("journal.went.confirm"));
    expect(shown).toHaveTextContent("Ada Example confirmed it on");
    // The button went, and the person is still at the rule.
    expect(within(shown).getByRole("heading")).toHaveFocus();
    expect(screen.queryByRole("button", { name: /^Confirm/ })).not.toBeInTheDocument();
  });

  test("nothing of a rule as it is whose words are on no page", async () => {
    await page(told([{ ...ABSTRACT, places: [], times: 0 }]));
    expect(row(LONGEST)).toHaveTextContent(words("journal.not_there"));
    expect(screen.queryByRole("button", { name: /^Confirm/ })).not.toBeInTheDocument();
    expect(button(`Change it: ${LONGEST}`)).toBeInTheDocument();
  });

  test("what the page has in place of it", async () => {
    const { user, press, named, ends, given } = await page();
    await named("Ada");
    await press(`Change it: ${LONGEST}`);
    const form = screen.getByRole("form", { name: `Give the rule: ${LONGEST}` });
    const [value, quote] = within(form).getAllByRole("textbox");
    if (!value || !quote) throw new Error("no fields");
    expect(value).toHaveValue("300");
    await user.clear(value);
    await user.type(value, "250{Enter}");
    // Enter writes nothing in anybody's name.
    expect(screen.queryByText(words("journal.doing.writing"))).not.toBeInTheDocument();
    await user.clear(quote);
    await user.type(quote, "At most 250 words");
    await press(`Write the rule, as Ada: ${LONGEST}`);
    await ends(says(told()));
    expect(given()).toMatchObject({ value: ["250"], quote: "At most 250 words" });
    await ends(refuses("quote", "these words are on no page"));
    expect(within(row(LONGEST)).getByRole("alert")).toHaveTextContent(/these words are on no page/);
    expect(value).toHaveValue("250");
  });

  test("a rule that the project does not have, with its value and its words", async () => {
    const { user, press, named, jobs } = await page();
    await named("Ada");
    await opens(user, "text");
    await press("Give the rule: The most tables");
    const { length } = jobs;
    await press("Write the rule, as Ada: The most tables");
    expect(jobs).toHaveLength(length);
    const [value, quote] = within(row("The most tables")).getAllByRole("textbox");
    expect(value).toBeInvalid();
    expect(quote).toBeInvalid();
    await waitFor(() => expect(value).toHaveFocus());
    await press("Leave it as it is: The most tables");
    expect(within(row("The most tables")).queryByRole("textbox")).not.toBeInTheDocument();
  });

  test("one of the values that the engine has, or yes or no", async () => {
    const { user, press, named, ends, given } = await page(
      told([ENGLISH, stated("graphical_abstract.required", true, "One is required")]),
    );
    await named("Ada");
    await press("Change it: The English it is written in");
    await user.click(within(row("The English")).getByRole("button", { name: /^en-GB/ }));
    await user.click(screen.getByRole("option", { name: "en-US" }));
    await press("Write the rule, as Ada: The English it is written in");
    await ends(says(told([ENGLISH])));
    expect(given()).toMatchObject({ value: ["en-US"] });
  });

  test("that the pages have no such rule, once they are told what goes", async () => {
    const { press, named, ends, given } = await page();
    await named("Ada");
    await press(`The pages have no such rule: ${LONGEST}`);
    expect(row(LONGEST)).toHaveTextContent(words("journal.none.goes"));
    await press(`Write that the pages have no such rule, as Ada: ${LONGEST}`);
    await ends(says(told()));
    expect(given()).toMatchObject({ no_rule: "limits.abstract_words", as_: "Ada" });
    const none = open("limits.abstract_words", { state: "none", person: word("none") });
    await ends(says(told([none, ...RULES.slice(1)])));
    // It is in another list now, which opens, and the focus is with it.
    const shown = row(LONGEST);
    expect(shown.closest("details")).toHaveAttribute("open");
    expect(within(shown).getByRole("heading")).toHaveFocus();
    expect(shown).toHaveTextContent(/Ada Example said on .* that the pages have no such rule/);
  });

  test("that the pages have none of a whole part, and that it is asked about again", async () => {
    const { user, press, named, ends, given } = await page();
    await named("Ada");
    await opens(user, "figures");
    await press("The pages have none of these: The figures’ files");
    await press("Write that the pages have no such rule, as Ada: The figures’ files");
    await ends(says(told()));
    expect(given()).toMatchObject({ no_rule: "figures" });
    const after = told([...RULES.slice(0, 3), ...NO_FIGURES]);
    await ends(says(after));
    expect(screen.getByText(/that the pages have none of these/)).toBeInTheDocument();
    // Of each there is nothing to take back by itself.
    expect(within(row("The kinds of file they")).queryByText(/Ask about/)).not.toBeInTheDocument();
    await press("Ask about it again: The figures’ files");
    await ends(says(after));
    expect(given()).toEqual({ take_out: "figures", json: true });
  });

  test("of a part only where the project has no rule of it", async () => {
    const { user } = await page(
      told([stated("figures.max_dpi", 600, "At most 600 dpi"), ...FIGURES.slice(0, 1)]),
    );
    await opens(user, "figures");
    expect(screen.queryByRole("button", { name: /^The pages have none/ })).not.toBeInTheDocument();
  });

  test("that a rule is to be taken out, after a question", async () => {
    const { press, ends, jobs, given } = await page();
    const { length } = jobs;
    await press(`Take it out: ${LONGEST}`);
    await press(words("ask.no"));
    expect(jobs).toHaveLength(length);
    await press(`Take it out: ${LONGEST}`);
    await press(words("journal.out.yes"));
    await ends(says(told()));
    expect(given()).toEqual({ take_out: "limits.abstract_words", json: true });
  });

  test("something that is no longer what was shown, and is told so", async () => {
    const { press, named, ends } = await page();
    await named("Ada");
    await press(`Confirm, as Ada: ${LONGEST}`);
    await ends(says(told([{ ...ABSTRACT, value: 200, sha256: "c".repeat(64) }])));
    expect(within(row(LONGEST)).getByRole("alert")).toHaveTextContent(words("journal.not.changed"));
    expect(row(LONGEST).querySelector(".rule-value")).toHaveTextContent("200");
  });

  test("something while the engine gives no answer", async () => {
    const { press, named, ends } = await page();
    await named("Ada");
    await press(`Confirm, as Ada: ${LONGEST}`);
    await ends(says(told()));
    await ends({ kind: "late" });
    await ends(says(told()));
    expect(within(row(LONGEST)).getByRole("alert")).toHaveTextContent(
      /can have been written or not/,
    );
  });

  test("one thing at a time: the buttons wait for the last", async () => {
    const { press, named, jobs } = await page();
    await named("Ada");
    await press(`Confirm, as Ada: ${LONGEST}`);
    const { length } = jobs;
    const other = button(`Take it out: ${LONGEST}`);
    expect(other).toHaveAttribute("aria-disabled", "true");
    await press(`Take it out: ${LONGEST}`);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(jobs).toHaveLength(length);
  });
});

describe("the page says", () => {
  test("where the rules stand, and from which pages they are", async () => {
    await page();
    expect(screen.getByText(/^1 rule is not confirmed by anybody/)).toBeInTheDocument();
    const list = screen.getByRole("list", { name: words("journal.about.pages") });
    expect(list).toHaveTextContent(`The page for authors: ${PAGE}`);
    expect(list).toHaveTextContent(SAVED.source_url);
    expect(list).toHaveTextContent("Saved on December 30, 2026.");
  });

  test("that a page is not as it was, or is not there", async () => {
    const more = { ...SAVED, path: "b.txt", kind: "further", sha256: null, as_recorded: null };
    await page(told(RULES, { pages: [{ ...SAVED, as_recorded: false }, more] }));
    const list = screen.getByRole("list", { name: words("journal.about.pages") });
    expect(list).toHaveTextContent(words("journal.about.changed"));
    expect(list).toHaveTextContent(words("journal.about.absent"));
  });

  test("that no page is saved", async () => {
    await page(told(RULES, { pages: [] }));
    expect(screen.getByText(words("journal.about.no_pages"))).toBeInTheDocument();
  });

  test("how the rules are begun where the project has none, with the tool for it", async () => {
    const { press, leads } = await page(NO_PROFILE);
    await press("Open the tool “journal”");
    expect(leads).toHaveBeenCalledWith(JOURNAL_COMMAND);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  test("why the file of rules cannot be read, and lists nothing", async () => {
    await page(UNREAD);
    expect(screen.getByText("line 96 cannot be read")).toBeInTheDocument();
    expect(screen.queryByText(words("journal.stated.title"))).not.toBeInTheDocument();
  });

  test("that what it shows is from before, where it could not be read again", async () => {
    const { press, ends } = await page();
    await press(words("journal.again"));
    await ends({ kind: "late" });
    expect(screen.getByRole("alert")).toHaveTextContent(words("journal.failed"));
    expect(screen.getByText(words("project.old"))).toBeInTheDocument();
    expect(row(LONGEST)).toBeInTheDocument();
  });
});

describe("the line in Send it", () => {
  test("says where the rules stand, and leads to them", async () => {
    const { press, leads } = await page(told(), { line: true });
    expect(screen.getByText("A Journal of Invented Papers")).toBeInTheDocument();
    expect(screen.getByText("To confirm")).toHaveAttribute("data-stands", "left");
    await press(words("journal.open"));
    expect(leads).toHaveBeenCalled();
  });

  test("says that no journal is named", async () => {
    await page(NO_JOURNAL, { line: true });
    expect(screen.getByText(/names no journal/)).toBeInTheDocument();
  });

  test("says what went wrong", async () => {
    const { ends } = await page(null, { line: true });
    await ends({ kind: "refused", said: "it cannot" });
    expect(screen.getByRole("alert")).toHaveTextContent("it cannot");
  });
});

describe("everyone can use it", () => {
  afterEach(() => i18n.changeLanguage("en"));
  /** As much of it at once as there is. */
  async function full() {
    const style = { style_name: "Vancouver", numbered: true, later: { a: "b" } };
    const all = told(
      [
        ...RULES,
        stated("references", style, "Cite in the Vancouver style"),
        stated("blinding", "double", "Double blind", { places: [], times: 0 }),
        stated("figures.later", 4, "Four of them", { asked: false, state: null }),
        open("boxes.highlights", { state: "none", person: word("none") }),
      ],
      { proposed_manual: [{}] },
    );
    const one = await page(all);
    await act(async () => {
      one.rules.named("Ada");
      one.rules.fill("references", { act: "confirm" });
      one.rules.fill("limits.tables", { act: "none" });
      one.rules.fill("figures", { act: "none" });
    });
    for (const fold of document.querySelectorAll("details")) fold.open = true;
  }

  test("with a screen reader", async () => {
    await full();
    const { violations } = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(violations.map((one) => [one.id, one.nodes.map((node) => node.html)])).toEqual([]);
  });

  test("in another language: each word is in the catalogue, or is the engine's or a person's", async () => {
    await i18n.changeLanguage(INVENTED);
    await full();
    expect(notTranslated(document.body)).toEqual([]);
  });
});
