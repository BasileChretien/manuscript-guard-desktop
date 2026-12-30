import "vscode-jsonrpc/node";
import { screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, test } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import type { Round, Told } from "../../src/panel/told.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { FOLDER, type Opened, opened, words } from "../support/panel-page.tsx";
import {
  COUNTED,
  FIRST,
  found,
  looked,
  raised,
  reading,
  SECOND,
  TOLD,
} from "../support/panel-rounds.ts";

const WHY = "the build stopped: a figure is not there";
/** A round of one reader. */
const roundOf = (...points: ReturnType<typeof raised>[]): Round => ({
  ...FIRST,
  outdated: false,
  superseded_by: null,
  reviewers: [
    {
      id: "statistics",
      role: "Statistician",
      asked: [{ reader: null, filed: true }],
      readings: [reading("mistral/large", points)],
    },
  ],
});
/** One the engine cannot read as a panel. */
const UNREADABLE: Round = {
  ...FIRST,
  readable: false,
  opened_on: null,
  outdated: false,
  superseded_by: null,
  reviewers: [],
  findings: [found("panel-invalid", "the panel has no reviewers", "fail")],
};
/** One that everybody asked has read, of a paper with a file that was on nobody's list. */
const UNCOVERED: Round = {
  ...roundOf(),
  outdated: true,
  findings: [found("review-uncovered", "round 1: no reviewer read other.md", "fail")],
};
/** The first round, once a second has read the paper as it is. */
const REPLACED = {
  rounds: [
    { ...FIRST, superseded_by: 2 },
    { ...roundOf(), round: 2, file: "review/panel-2.yaml" },
  ],
  rounds_complete: 2,
};
/** The engine could not say it, and why. */
const fails = async (page: Opened) => {
  const { id } = page.runs().at(-1);
  await page.says({ method: "job/output", params: { id, stream: "stderr", text: `${WHY}\n` } });
  await page.answers({ result: { exit: 2, line: [], json: null } });
};

const STATES: Record<string, (page: Opened) => Promise<void>> = {
  "the engine reading": async ({ names, press }) => {
    await names();
    await press(words("wrote.show"));
  },
  "what they wrote": ({ tells }) => tells(),
  "every kind of point": ({ tells }) =>
    tells({
      rounds: [
        roundOf(
          raised("1", { ask: "computation", quote: "a b c d", filed: looked("not-checked") }),
          raised("2", { ask: "new-data", findings: [found("other", "said of a point")] }),
          raised("3", {
            quote: "a b c d",
            filed: looked("not-checked"),
            today: looked("not-found"),
            answered: true,
            answer: {
              resolution: "Done.",
              resolved_on: null,
              overridden: "And not all of it.",
              overridden_by: "The first author",
            },
          }),
        ),
      ],
    }),
  "no round": ({ tells }) => tells({ rounds: [], findings: [] }),
  "a round with no point": ({ tells }) => tells({ rounds: [roundOf()] }),
  "a paper that could not be printed": ({ tells }) => tells({ not_printed: WHY }),
  "a panel that cannot be read": ({ tells }) => tells({ rounds: [UNREADABLE] }),
  "a round that a later one has replaced": ({ tells }) => tells(REPLACED),
  "a round with a file on nobody's list": ({ tells }) => tells({ rounds: [UNCOVERED] }),
  "a reviewer that anybody can be": ({ tells }) => {
    const [one] = FIRST.reviewers;
    const asked = [{ reader: null, filed: false }];
    return tells({ rounds: [{ ...FIRST, reviewers: [{ ...one, asked, readings: [] } as never] }] });
  },
  "what could not be said": async (page) => {
    await STATES["the engine reading"]?.(page);
    await fails(page);
  },
  "what could not be said again": async (page) => {
    await page.tells();
    await page.press(words("wrote.again"));
    await fails(page);
  },
};

afterEach(() => i18n.changeLanguage("en"));

describe.each(Object.entries(STATES))("%s", (_, reach) => {
  test("can be used with a screen reader", async () => {
    await reach(await opened());
    const { violations } = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    expect(violations.map((one) => [one.id, one.nodes.map((node) => node.html)])).toEqual([]);
  });

  test("says nothing that is not in the catalogue, but what others said", async () => {
    await i18n.changeLanguage(INVENTED);
    await reach(await opened());
    expect(notTranslated(document.body)).toEqual([]);
  });
});

const section = () => screen.getByRole("region", { name: "What they wrote" });
/** The point that says this. */
const point = (says: string) => {
  const one = within(section()).getByText(says).closest("li");
  if (!one) throw new Error(`no point says ${says}`);
  return within(one);
};
const mark = (says: string) =>
  within(section()).getByText(says).closest("li")?.getAttribute("data-severity");
const ANSWERED = { result: { exit: 0, line: [], json: TOLD } };

test("it is asked for once the person wants it, with a job that sends and writes nothing", async () => {
  const { runs, tells, shell } = await opened();
  expect(runs()).toEqual([]);
  await tells();
  expect(runs()).toHaveLength(1);
  expect(runs()[0].params).toEqual({ command: "review", values: { json: true }, folder: FOLDER });
  expect(shell.keyed).toEqual([]);
});

test("with no paper named, the page asks for it and the engine is asked nothing", async () => {
  const { press, runs } = await opened();
  await press("Show what they wrote");
  expect(runs()).toEqual([]);
  expect(screen.getByText(words("wrong.missing"))).toBeInTheDocument();
});

test("the last round is open, with its serious points, and the rest waits to be opened", async () => {
  const { tells } = await opened();
  await tells();
  const page = within(section());
  expect(page.getByRole("heading", { name: "Round 2" })).toBeInTheDocument();
  expect(page.queryByRole("heading", { name: "Round 1" })).not.toBeInTheDocument();
  const folded = (says: string) => page.getByText(says).closest("details");
  expect(folded("The sample size has no reason.")).toHaveAttribute("open");
  expect(folded("The design cannot show a cause.")).toHaveAttribute("open");
  expect(folded("Say how the reports were counted.")).not.toHaveAttribute("open");
  const before = folded("The interval is not given.")?.parentElement?.closest("details");
  expect(before).not.toHaveAttribute("open");
  expect(before?.querySelector("summary")).toHaveTextContent("Round 1: 1 point, 0 with no answer.");
  expect(page.getByText("5 points, 4 with no answer.")).toBeInTheDocument();
  expect(page.getByText(/^Rounds the engine asks for/)).toHaveTextContent(
    "submitted: 2. Rounds that count now: 0.",
  );
});

test("a point has its words of the paper, its reader, where it is and what it asks for", async () => {
  const { tells } = await opened();
  await tells();
  const one = point("Say how the reports were counted.");
  expect(one.getByText("Statistician: mistral/large")).toBeInTheDocument();
  expect(one.getByText(COUNTED).closest("blockquote")).toBeInTheDocument();
  expect(one.getByText("Methods (main.md)")).toBeInTheDocument();
  expect(one.getByText("Methods, the first paragraph")).toBeInTheDocument();
  expect(one.getByText("Minor")).toBeInTheDocument();
  expect(one.getByText("No answer")).toBeInTheDocument();
  expect(one.getByText(/^It asks you to report/)).toBeInTheDocument();
  expect(one.getByText("Two of us counted")).toBeInTheDocument();
  // They stand there still, which needs no words.
  expect(one.queryByText(/^These words are/)).not.toBeInTheDocument();
  expect(one.queryByText(/needs an answer/)).not.toBeInTheDocument();
});

test("readers of one sentence are said, and not who is right", async () => {
  const { tells } = await opened();
  await tells();
  const one = point("Say how the reports were counted.");
  const said = one.getByText(/^Another reader has a point about the same sentence/);
  expect(said).toHaveTextContent(/: A colleague$/);
  expect(within(section()).getAllByText(/about the same sentence/)).toHaveLength(2);
});

test("words that were in nothing the reader was given are said to be that", async () => {
  const { tells } = await opened();
  await tells();
  const one = point("The sample size has no reason.");
  expect(one.getByText(/^These words were not found in what this reader/)).toBeInTheDocument();
  expect(one.getByText(/^This one needs an answer/)).toBeInTheDocument();
  expect(mark("The sample size has no reason.")).toBe("fail");
  // An answered one no longer stops anything.
  expect(mark("The design cannot show a cause.")).toBe("info");
  expect(mark("Say how the reports were counted.")).toBe("info");
  // The page has said it.
  expect(one.queryByText("statistics s2: The sample size")).not.toBeInTheDocument();
  expect(point("The point s3.").getByText(/^These are too few words/)).toBeInTheDocument();
});

test("words that are gone are said to be gone, and where they stood, and not to answer it", async () => {
  const { tells } = await opened();
  await tells();
  const one = point("The interval is not given.");
  expect(one.getByText(/^These words are no longer in the paper/)).toHaveTextContent(
    "That does not say that the change answers the point.",
  );
  expect(one.getByText(/^When it was read/)).toHaveTextContent("Results (main.md)");
});

test("where the paper could not be printed, no words are said to be gone, and why is said", async () => {
  const { tells } = await opened();
  await tells({ not_printed: WHY });
  expect(within(section()).getByText(WHY)).toBeInTheDocument();
  const one = point("The interval is not given.");
  expect(one.queryByText(/no longer in the paper/)).not.toBeInTheDocument();
  expect(one.getByText(/is not known\.$/)).toBeInTheDocument();
});

test("an answer is what was done and when, or why not and who decided it", async () => {
  const { tells } = await opened();
  await tells();
  const done = point("The interval is not given.");
  expect(done.getByText("Answered")).toBeInTheDocument();
  expect(done.getByText(/^What was done/)).toHaveTextContent(
    "What was done: The interval is given in the Results.",
  );
  expect(done.getByText("2026-12-22").closest("p")).toHaveTextContent("Answered on 2026-12-22");
  const left = point("The design cannot show a cause.");
  expect(left.getByText(/^Left as it is/)).toHaveTextContent("about an earlier trial.");
  expect(left.getByText("Who decided that is not recorded.")).toBeInTheDocument();
  expect(left.getByText("That a report is not a case.")).toBeInTheDocument();
});

test("each reader's verdict is shown, with its day and summary, and that it decides nothing", async () => {
  const { tells } = await opened();
  await tells({ rounds: [SECOND] });
  const page = within(section());
  const one = page.getByText(/^The count is clear/).closest("li");
  expect(one).toHaveTextContent("Statistician: mistral/large");
  expect(one).toHaveTextContent(/Verdict: minor revision\s*Read on 2026-12-28/);
  // A day has no word in it that would show who wrote it.
  expect(within(one as HTMLElement).getByText("2026-12-28")).toHaveAttribute("data-from", "person");
  expect(page.getByText("reject").closest("li")).toHaveTextContent("A colleague");
  expect(page.getByText(/^A verdict decides nothing/)).toBeInTheDocument();
});

test("what the checks say of the review, of a round and of a reading is in their words", async () => {
  const { tells } = await opened();
  await tells();
  const page = within(section());
  const review = page.getByRole("list", { name: "What the checks say of the review:" });
  expect(within(review).getByText("0 of 2 review round(s) complete")).toBeInTheDocument();
  const round = within(page.getByRole("list", { name: "What the checks say of this round:" }));
  expect(round.getByText(/models of one family/)).toBeInTheDocument();
  expect(round.getByText("round 2: words not found")).toBeInTheDocument();
  expect(round.getAllByRole("listitem")).toHaveLength(3);
});

/** What the engine says once it is asked again. */
const now = async ({ press, answers }: Opened, change: Partial<Told>) => {
  await press(words("wrote.again"));
  await answers({ result: { exit: 0, line: [], json: { ...TOLD, ...change } } });
};
const behind = () =>
  within(section())
    .queryAllByText(/This round does not cover the paper|in place of this one/)
    .map((one) => one.textContent);

test("a round the paper has left behind says so, and that one has to read it again", async () => {
  const { tells } = await opened();
  await tells();
  // The second waits for somebody, and is of the paper as it is.
  expect(behind()).toEqual([`${words("wrote.changed")} ${words("wrote.outdated")}`]);
});

test("one that a later round has replaced says which, and that its major points stay due", async () => {
  const { tells } = await opened();
  await tells(REPLACED);
  const by = words("wrote.superseded", { round: "2" });
  expect(behind()).toEqual([`${words("wrote.changed")} ${by}`]);
  expect(by).toContain("still needs one");
});

test("a paper is not said to have changed where a file of it was on nobody's list", async () => {
  const page = await opened();
  await page.tells({ rounds: [UNCOVERED] });
  expect(behind()).toEqual([`${words("wrote.uncovered")} ${words("wrote.outdated")}`]);
  // It says that the checks name the file.
  expect(within(section()).getByText("round 1: no reviewer read other.md")).toBeInTheDocument();
  // Once it is replaced, the engine gives no reason that the page could say.
  const findings = [found("review-superseded", "round 1: no reviewer read other.md", "info")];
  await now(page, { ...REPLACED, rounds: [{ ...UNCOVERED, superseded_by: 2, findings }] });
  expect(behind()).toEqual([words("wrote.superseded", { round: "2" })]);
});

test("where it has changed and a file was on nobody's list, both are said", async () => {
  const { tells } = await opened();
  await tells({ rounds: [{ ...FIRST, findings: UNCOVERED.findings }] });
  const both = ["changed", "uncovered", "outdated"].map((one) => words(`wrote.${one}`));
  expect(behind()).toEqual([both.join(" ")]);
});

test("the rounds that count are not said to be those in which everybody has read", async () => {
  const page = await opened();
  // The engine: everybody asked has read, a sentence was added since, and none counts.
  await page.tells({ rounds: [FIRST], rounds_complete: 0 });
  expect(FIRST.complete).toBe(true);
  expect(within(section()).getByText(/Rounds that count now: 0\.$/)).toBeInTheDocument();
  expect(within(section()).getByText(words("wrote.rounds_say"))).toBeInTheDocument();
  await now(page, REPLACED);
  expect(within(section()).getByText(/Rounds that count now: 2\.$/)).toBeInTheDocument();
});

test("a panel that cannot be read is no round with no point", async () => {
  const { tells } = await opened();
  await tells({ rounds: [UNREADABLE], findings: [] });
  const page = within(section());
  expect(page.getByText(/^The engine cannot read this file as a panel/)).toBeInTheDocument();
  expect(page.getByText("the panel has no reviewers")).toBeInTheDocument();
  expect(page.queryByText("No point.")).not.toBeInTheDocument();
});

const ASK = "See what would be sent to ask again";
test("one that has not read can be asked again for that round, which first shows what would go", async () => {
  const { tells, press, runs, answers, user } = await opened();
  await user.click(screen.getByRole("switch", { name: /analysis plan/ }));
  await tells();
  const missing = within(section()).getByText("Statistician: lab/a-model");
  expect(missing.closest("div")).toHaveTextContent("No reading that counts is there yet from:");
  await press(ASK);
  expect(runs()).toHaveLength(2);
  expect(runs()[1].params).toEqual({
    command: "review",
    values: { run: true, dry_run: true, json: true, round: 2 },
    folder: FOLDER,
  });
  expect(screen.getByRole("switch", { name: /analysis plan/ })).not.toBeChecked();
  const { SENDING } = await import("../support/sending.ts");
  await answers({ result: { exit: 0, line: [], json: SENDING } });
  expect(screen.getByRole("region", { name: "What would be sent" })).toHaveFocus();
  // What they wrote is still there.
  expect(within(section()).getByRole("heading", { name: "Round 2" })).toBeInTheDocument();
});

test("a round that everybody has read asks for nobody", async () => {
  const { tells } = await opened();
  await tells({ rounds: [FIRST] });
  expect(screen.queryByRole("button", { name: ASK })).not.toBeInTheDocument();
});

test("while the engine reads, nothing else of the page begins", async () => {
  const { shows, press, runs, answers } = await opened();
  await shows();
  await press("Show what they wrote");
  expect(runs()).toHaveLength(2);
  // Each button that waits says that it does.
  const waiting = ["Show what they wrote", words("panel.look"), words("panel.send")];
  for (const name of waiting) {
    expect(screen.getByRole("button", { name }), name).toHaveAttribute("aria-disabled", "true");
  }
  await press("Show what they wrote");
  await press(words("panel.look"));
  await press(words("panel.send"));
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(runs()).toHaveLength(2);
  await answers(ANSWERED);
  await press(words("panel.send"));
  expect(screen.getByRole("alertdialog")).toBeInTheDocument();
});

test("once a panel has read, what it wrote is there without being asked for", async () => {
  const { sends, runs, answers } = await opened();
  await sends();
  expect(runs()).toHaveLength(2);
  await answers({ result: { exit: 0, line: [], json: null } });
  expect(runs()).toHaveLength(3);
  expect(runs()[2].params).toEqual({ command: "review", values: { json: true }, folder: FOLDER });
  await answers(ANSWERED);
  expect(within(section()).getByRole("heading", { name: "Round 2" })).toBeInTheDocument();
});

test("nor is it asked for once a plan was read, whose rounds are not among them", async () => {
  const { sends, runs, answers, user } = await opened();
  await user.click(screen.getByRole("switch", { name: /analysis plan/ }));
  await sends({ design: true });
  await answers({ result: { exit: 0, line: [], json: null } });
  expect(runs()).toHaveLength(2);
});

test("on coming back it is read again, since the paper can have changed", async () => {
  const { tells, press, runs, answers } = await opened();
  await tells();
  await press(words("menu.audit"));
  expect(runs()).toHaveLength(1);
  await press(words("menu.panel"));
  expect(runs()).toHaveLength(2);
  // The last is there meanwhile.
  expect(within(section()).getByRole("heading", { name: "Round 2" })).toBeInTheDocument();
  await answers({ result: { exit: 0, line: [], json: { ...TOLD, rounds: [FIRST] } } });
  expect(within(section()).getByRole("heading", { name: "Round 1" })).toBeInTheDocument();
  expect(within(section()).queryByRole("heading", { name: "Round 2" })).not.toBeInTheDocument();
});

test("a page that never showed it asks nothing on coming back", async () => {
  const { names, press, runs } = await opened();
  await names();
  await press(words("menu.audit"));
  await press(words("menu.panel"));
  expect(runs()).toEqual([]);
});

test("what one paper's readers wrote is not shown for another", async () => {
  const { tells, names, press, answers } = await opened();
  await tells();
  await names("C:/papers/other");
  expect(within(section()).queryByRole("heading", { name: "Round 2" })).not.toBeInTheDocument();
  await press("Show what they wrote");
  expect(within(section()).queryByRole("heading", { name: "Round 2" })).not.toBeInTheDocument();
  await answers({ result: { exit: 2, line: [], json: null } });
  expect(within(section()).getByText(/could not say what they wrote/)).toBeInTheDocument();
  expect(within(section()).queryByRole("heading", { name: "Round 2" })).not.toBeInTheDocument();
});

test("where it cannot be read again, the last stays and is said to be old, with the reason", async () => {
  const page = await opened();
  await page.tells();
  await page.press("Read it again");
  await fails(page);
  const now = within(section());
  expect(now.getByText(WHY)).toBeInTheDocument();
  expect(now.getByText(/^What is below is from before/)).toBeInTheDocument();
  expect(now.getByRole("heading", { name: "Round 2" })).toBeInTheDocument();
});

test("a paper that nobody was asked to read says that", async () => {
  const { tells } = await opened();
  await tells({ rounds: [], rounds_complete: 0 });
  expect(within(section()).getByText(/^Nobody has been asked to read/)).toBeInTheDocument();
});

test("a reading that waits for an agent's tool is said to, until it begins", async () => {
  const page = await opened();
  await page.names();
  await page.press(words("wrote.show"));
  const said = words("run.waiting", { command: "bind" });
  const id = () => page.runs().at(-1).id;
  const waits = () => page.says({ method: "job/waiting", params: { id: id(), command: "bind" } });
  await waits();
  expect(screen.getByText(said)).toBeInTheDocument();
  expect(screen.queryByText(words("wrote.reading"))).toBeNull();
  await page.says({ method: "job/begun", params: { id: id() } });
  expect(screen.getByText(words("wrote.reading"))).toBeInTheDocument();
  // What was waited for is not said of what comes after it.
  await waits();
  await fails(page);
  await page.press(words("wrote.show"));
  expect(screen.queryByText(said)).toBeNull();
  expect(screen.getByText(words("wrote.reading"))).toBeInTheDocument();
});
