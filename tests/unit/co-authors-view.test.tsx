// The page "Co-authors": whom a page is made for, whose a file that came back is and what it says before
// anything is recorded, and where each of them stands.

import "vscode-jsonrpc/node";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, test, vi } from "vitest";
import { CoAuthorsScreen } from "../../src/co-authors/CoAuthorsScreen.tsx";
import { CoAuthors } from "../../src/co-authors/co-authors.ts";
import type { Look, Standing } from "../../src/co-authors/told.ts";
import type { Outcome } from "../../src/engine/client.ts";
import { i18n } from "../../src/i18n/index.ts";
import { done, engine, project, ROOT, settled } from "../support/ai-use.ts";
import {
  ADA,
  APPROVALS,
  approval,
  approved,
  BLAISE,
  CLEO,
  given,
  look,
  looks,
  makes,
  NOBODY_YET,
  PAGES,
  PRINT,
  person,
  recorded,
  returned,
  reviews,
  SOME_ANSWERED,
  stands,
} from "../support/co-authors.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { panelOf } from "../support/panel-answers.ts";
import { command } from "../support/shell.ts";

const words = (key: string, given = {}) => i18n.t(key as "name", given);
const BACK = "C:\\back\\answers-ada.json";
const IMPORTS = command("import", "take a Word file back");

/** The page, with an engine that says `told`, and what a person does on it. */
async function page(told: Standing | null = NOBODY_YET, { importing = true } = {}) {
  const one = engine();
  const open = project();
  const all = new CoAuthors(one.turns, panelOf(one.turns));
  const documents = { open: vi.fn(async () => {}), show: vi.fn(async () => {}) };
  const leads = vi.fn();
  render(
    <CoAuthorsScreen
      coAuthors={all}
      root={ROOT}
      project={open}
      documents={documents}
      choose={{ file: async () => BACK, folder: async () => null, newFile: async () => null }}
      importing={importing ? IMPORTS : null}
      open={leads}
      back={() => {}}
    />,
  );
  const ends = (how: Outcome, said?: string) =>
    act(async () => {
      await settled();
      await one.ends(how, said);
    });
  const last = () => one.jobs.at(-1)?.job;
  const stand = async (now: Standing, approvals = APPROVALS) => {
    await ends(stands(now));
    await ends(approved(approvals));
    if (last()?.command === "review") await ends(reviews([]));
  };
  if (told) await stand(told);
  const user = userEvent.setup();
  const press = (name: string | RegExp) => user.click(screen.getByRole("button", { name }));
  const drops = (...files: string[]) =>
    act(async () => {
      all.here?.take(files);
      await settled();
    });
  const back = async (said: Look = look()) => {
    await drops(BACK);
    await ends(looks(said, said.refused ? 2 : 0));
  };
  return { ...one, all, open, documents, leads, user, press, ends, stand, drops, back, last };
}

const part = (title: string) => {
  const section = screen.getByRole("heading", { name: words(title) }).closest("section");
  if (!section) throw new Error(`${title} heads no section`);
  return section;
};
const YES = "co_authors.look.yes";
const yes = () => screen.queryByRole("button", { name: words(YES) });
const box = (name: string) => screen.getByRole("checkbox", { name });
const refusal = (code: string, says: string) => ({ code, says, file: null });

const NOTED = {
  file: "review/ada.yaml",
  refused: null,
  filed: [
    { id: "c1", text: "Say why.\n\nIt is not clear.", anchored: "We left out two" },
    { id: "c2", text: "Good", anchored: "" },
  ],
  already: 1,
  reworded: ["c0"],
};
/** Another's name in a file that no page here made. */
const CLAIMED = returned({
  ...{ by: "Dora Gone (another ORCID iD)", says_by: "Dora Gone" },
  ...{ author: false, orcid_differs: true, page: null },
  screened: { said: ["text is hidden in the note of two"] },
  answers: [
    given({ id: "a", status: "maybe", became: "not-recorded", why: "maybe is no answer" }),
    given({ id: "b", status: "unsure", became: "changed", why: "the sentence has changed" }),
    given({ id: "c", became: "already" }),
    given({
      id: "d",
      at: "2026-12-01T10:00:00+09:00",
      replaces: { status: "wrong", note: "no", at: "2026-12-05T10:00:00+09:00" },
    }),
  ],
  comments: [NOTED, { ...NOTED, file: "b", filed: [], refused: "the record is cut short" }],
});
const WORKS = [
  {
    ...{ key: "smith2020", state: "no copy", link: "https://example.org/smith", items: 2 },
    ...{ save_as: "literature/smith2020.pdf", stops: true },
  },
  {
    ...{ key: "doe2021", state: "one page of it", link: null, items: 1 },
    ...{ save_as: "literature/doe2021.pdf", stops: false },
  },
];
const TROUBLED: Standing = {
  ...SOME_ANSWERED,
  people: [
    ...SOME_ANSWERED.people,
    person("Eve Twin", { why: "two authors have this name" }),
    person("Dora Gone", { author: false, why: "not an author in authors.yaml" }),
    person("Far Away", {
      page: { built_on: "no day", file: "//host/page.html", there: null, asks_now: true },
    }),
  ],
  disagreements: [
    { id: "x", title: "2.6", answers: [recorded(), recorded({ by: BLAISE, status: "ok" })] },
  ],
  ...{ changed: [recorded()], earlier: [recorded(), recorded()], gone: [recorded()] },
  ...{ unread_comments: ["review/one.yaml: cut short"], notes: ["one more thing"] },
};

type Reach = (reached: typeof page) => Promise<unknown>;
const STATES: Record<string, Reach> = {
  "while it is read": (to) => to(null),
  "where nobody has a page": (to) => to(),
  "where some have answered": (to) => to(SOME_ANSWERED),
  "where much is not as it should be": (to) => to(TROUBLED),
  "where nobody can have a page": (to) => to({ ...NOBODY_YET, people: [] }),
  "where there is nothing to ask": (to) =>
    to({ ...NOBODY_YET, refused: refusal("items", "no value yet"), counts: null, people: [] }),
  "where it cannot be read": async (to) => {
    const { ends } = await to(null);
    await ends(done(null, 2), "manuscript-guard: paper.yaml: bad\n");
  },
  "where it cannot be read again": async (to) => {
    const { ends, press } = await to(SOME_ANSWERED);
    await press(words("co_authors.again"));
    await ends({ kind: "busy", command: "build", isElsewhere: false });
  },
  "where it is not known who approved": async (to) => {
    const { ends } = await to(null);
    await ends(stands(SOME_ANSWERED));
    await ends(done(null, 2));
  },
  "with nobody ticked": async (to) => {
    const { press } = await to();
    await press(words("co_authors.pages.run"));
  },
  "once pages are made": async (to) => {
    const { ends, press, stand } = await to();
    await press(words("co_authors.pages.all"));
    await press(words("co_authors.pages.run"));
    await ends(
      makes({
        ...PAGES,
        ...{ to: null, works: WORKS.slice(1), for_coauthors_only: true },
        left_out: [{ by: "Eve Twin", why: "two authors have this name" }],
        ...{ in_git: ["checks/check-cleo.html"], notes: ["one is large"] },
      }),
    );
    await stand(SOME_ANSWERED);
  },
  "where a work is missing": async (to) => {
    const { ends, press, stand, user } = await to();
    await user.click(box(ADA));
    await press(words("co_authors.pages.run"));
    const refused = refusal("works", "smith2020: no copy");
    await ends(makes({ ...PAGES, refused, pages: [], works: WORKS }, 2));
    await stand(NOBODY_YET);
  },
  "where the pages were not begun": async (to) => {
    const { ends, press, stand, user } = await to();
    await user.click(box(ADA));
    await press(words("co_authors.pages.run"));
    await ends({ kind: "late" });
    await stand(NOBODY_YET);
  },
  "with no file named": async (to) => {
    const { press } = await to();
    await press(words("co_authors.back_from.run"));
  },
  "with a Word file": async (to) => {
    const { drops } = await to();
    await drops("C:\\back\\paper.docx");
  },
  "with a file from a page made here": async (to) => {
    const { back } = await to();
    await back(look({ files: [returned({ comments: [NOTED] })], notes: ["read"] }));
  },
  "with a file that only claims a name": async (to) => {
    const { back } = await to();
    await back(look({ files: [CLAIMED, returned({ file: "C:\\back\\b.json", answers: [] })] }));
  },
  "with a file from an old page": async (to) => {
    const { back } = await to();
    const { page: from } = returned();
    await back(look({ files: [returned({ page: from && { ...from, asks_now: false } })] }));
  },
  "with a file in which they approve the paper": async (to) => {
    const { back } = await to();
    await back(look({ files: [returned({ approval: approval() })] }));
  },
  "with approvals that are not put on record": async (to) => {
    const { back } = await to();
    const why = "theirs of 2026-12-30 is of this version";
    const files = (["earlier", "already", "stands", "not-recorded"] as const).map((became) =>
      returned({
        file: `C:\\back\\${became}.json`,
        approval: approval({ became, why: became === "earlier" ? null : why }),
      }),
    );
    await back(look({ files }));
  },
  "once an approval is recorded": async (to) => {
    const { back, ends, press, stand } = await to();
    const files = [returned({ approval: approval() })];
    await back(look({ files }));
    await press(words(YES));
    await ends(looks(look({ files, written: true })));
    await stand(SOME_ANSWERED);
  },
  "with a file of no use": async (to) => {
    const { back } = await to();
    await back(look({ refused: refusal("unread", "this is no answers file"), files: [] }));
  },
  "with a file nothing is said of": async (to) => {
    const { drops, ends } = await to();
    await drops(BACK);
    await ends({ kind: "lost" });
  },
  "once it is recorded": async (to) => {
    const { back, ends, press, stand } = await to();
    const files = [returned({ comments: [NOTED] })];
    await back(look({ files }));
    await press(words(YES));
    await ends(looks(look({ files, written: true })));
    await stand(SOME_ANSWERED);
  },
  "where it changed before the yes": async (to) => {
    const { back, ends, press, stand } = await to();
    await back();
    await press(words(YES));
    await ends(looks(look({ refused: refusal("not-agreed", "not as shown") }), 2));
    await stand(NOBODY_YET);
  },
  "where nobody knows whether it was recorded": async (to) => {
    const { back, ends, press, stand } = await to();
    await back();
    await press(words(YES));
    await ends({ kind: "lost" });
    await stand(NOBODY_YET);
  },
  "where the yes was not taken": async (to) => {
    const { back, ends, press, stand } = await to();
    await back();
    await press(words(YES));
    await ends({ kind: "busy", command: "build", isElsewhere: true });
    await stand(NOBODY_YET);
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

  test("says nothing that is not in the catalogue, but what the engine or a person said", async () => {
    await i18n.changeLanguage(INVENTED);
    await reach(page);
    expect(notTranslated(document.body)).toEqual([]);
  });
});

test("a page is made for the person that is ticked, and the page says that it sends nothing", async () => {
  const { ends, last, press, stand, user } = await page();
  const pages = part("co_authors.pages.title");
  expect(pages).toHaveTextContent("The app sends nothing.");
  expect(pages).toHaveTextContent("when you move the paper to internal review");
  await user.click(box(BLAISE));
  await press(words("co_authors.pages.run"));
  await act(settled);
  expect(last()?.values).toEqual({ verb: "build", json: true, name: BLAISE });
  await ends(makes({ ...PAGES, pages: [{ by: BLAISE, path: "C:\\p\\check-b.html" }] }));
  await stand(SOME_ANSWERED);
  expect(pages).toHaveTextContent("1 page is made, for: Blaise Sample");
  expect(pages).toHaveTextContent(`Each page asks them to send their answers to: ${ADA}`);
  expect(box(BLAISE)).not.toBeChecked();
});

test("with nobody ticked it says so, and makes none", async () => {
  const { jobs, press, user } = await page();
  await press(words("co_authors.pages.run"));
  expect(jobs).toHaveLength(3);
  expect(screen.getByRole("group")).toHaveAccessibleDescription(words("co_authors.pages.none"));
  await user.click(box(ADA));
  expect(screen.queryByText(words("co_authors.pages.none"))).toBeNull();
  await user.click(box(ADA));
  expect(box(ADA)).not.toBeChecked();
});

test("no page is offered for who shares a name, nor for who is no author", async () => {
  await page(TROUBLED);
  expect(screen.getAllByRole("checkbox")).toHaveLength(4);
  for (const name of ["Eve Twin", "Dora Gone"])
    expect(screen.queryByRole("checkbox", { name })).toBeNull();
  const each = within(part("co_authors.stands.title"));
  expect(each.getByText("two authors have this name")).toHaveAttribute("data-from", "engine");
});

test("a page whose file is there is shown in its folder, and one that is not there is not", async () => {
  const { documents, press } = await page(SOME_ANSWERED);
  const list = screen.getByRole("list", { name: words("co_authors.pages.there") });
  expect(within(list).getAllByRole("listitem")).toHaveLength(1);
  expect(list).toHaveTextContent("For: Ada Example");
  await press(/check-ada-example\.html/);
  // The engine names it from the project's folder, and Windows needs all of it.
  const [path] = documents.show.mock.calls[0] as unknown as [string];
  expect(path.replaceAll("\\", "/")).toBe(`${ROOT}/checks/check-ada-example.html`);
});

test("works that stop the pages are each named once, with where their copy goes", async () => {
  await STATES["where a work is missing"]?.(page);
  const pages = part("co_authors.pages.title");
  expect(pages).toHaveTextContent(words("co_authors.pages.works_stop"));
  expect(within(pages).getAllByText("smith2020")).toHaveLength(1);
  expect(pages).toHaveTextContent("Save its PDF as: literature/smith2020.pdf");
  // The other stops nothing.
  expect(pages).not.toHaveTextContent("doe2021");
  expect(box(ADA)).toBeChecked();
});

test("a file saved from a page made here is shown as such, before anything is recorded", async () => {
  const { back, jobs } = await page();
  await back();
  const file = screen.getByRole("article", { name: "answers-ada.json" });
  expect(file).toHaveTextContent("saved from the page made here for: Ada Example");
  expect(file).toHaveTextContent("The app cannot tell who filled it in.");
  expect(file).not.toHaveTextContent(words("co_authors.file.claims"));
  expect(file).toHaveTextContent("It has 2 answers. Right: 1. Wrong: 1.");
  const see = within(file).getByRole("list", { name: words("co_authors.file.see") });
  expect(within(see).getAllByRole("listitem")).toHaveLength(1);
  expect(see).toHaveTextContent("Something is wrong");
  expect(within(see).getByText("it is another cohort")).toHaveAttribute("data-from", "person");
  expect(jobs.filter(({ job }) => job.values.verb === "import")).toHaveLength(1);
  expect(jobs.at(-1)?.job.values).toMatchObject({ dry_run: true });
  expect(screen.getByRole("heading", { name: words("co_authors.look.title") })).toHaveFocus();
});

test("one that no page here made is shown as only claiming a name", async () => {
  const { back } = await page();
  await back(look({ files: [CLAIMED] }));
  const file = screen.getByRole("article");
  expect(file).toHaveTextContent(words("co_authors.file.claims"));
  expect(file).toHaveTextContent("The name it gives: Dora Gone");
  expect(file).not.toHaveTextContent("saved from the page made here");
  expect(file).toHaveTextContent("Its answers go under the name: Dora Gone (another ORCID iD)");
  expect(file).toHaveTextContent(words("co_authors.file.orcid"));
  expect(file).toHaveTextContent(words("co_authors.file.hidden"));
  // Each that is not a plain yes, and none that is in the record already.
  const see = within(file).getByRole("list", { name: words("co_authors.file.see") });
  expect(within(see).getAllByRole("listitem")).toHaveLength(3);
  expect(see).toHaveTextContent("The file has a word here that is no answer: maybe");
  expect(see).toHaveTextContent(
    "This one is not recorded. The engine says why: maybe is no answer",
  );
  expect(see).toHaveTextContent(
    "counts for nothing. The engine says why: the sentence has changed",
  );
  expect(see).toHaveTextContent(words("co_authors.file.older"));
  expect(file).toHaveTextContent("1 of its answers is in the record already");
  expect(file).toHaveTextContent("Their notes on the paper cannot be kept.");
  expect(file).toHaveTextContent("On: We left out two");
});

test("nothing is recorded without the yes, which names whose word it is", async () => {
  const { back, ends, jobs, last, press, stand } = await page();
  await back(look({ files: [returned(), returned({ file: "C:\\back\\b.json" }), CLAIMED] }));
  expect(screen.getByText(/^Say yes only if/)).toHaveTextContent(
    "Say yes only if you take these files as the word of: Ada Example, Dora Gone (another ORCID iD)",
  );
  const before = jobs.length;
  await press(words("co_authors.look.leave"));
  expect(jobs).toHaveLength(before);
  expect(yes()).toBeNull();
  await back();
  await press(words(YES));
  await act(settled);
  expect(last()?.values).toMatchObject({ answers: [BACK], agreed: PRINT });
  expect(last()?.values).not.toHaveProperty("dry_run");
  await ends(looks(look({ written: true })));
  await stand(SOME_ANSWERED);
  expect(screen.getByRole("heading", { name: words("co_authors.look.recorded") })).toBeVisible();
  expect(yes()).toBeNull();
  expect(screen.queryByText(words("co_authors.file.see"))).toBeNull();
  await press(words("co_authors.look.close"));
  expect(screen.queryByRole("article")).toBeNull();
});

test("where there is nothing new in a file, or it cannot be recorded, no yes is asked for", async () => {
  const { back } = await page();
  await back(look({ files: [returned({ answers: [given({ became: "already" })] })] }));
  expect(yes()).toBeNull();
  expect(screen.getByText(words("co_authors.look.nothing"))).toBeInTheDocument();
  await back(look({ refused: refusal("unread", "this is no answers file"), files: [] }));
  expect(yes()).toBeNull();
  expect(screen.getByRole("alert")).toHaveTextContent("this is no answers file");
});

test("where only a part could be recorded, that is said of what is shown, with why", async () => {
  const { back, ends, press, stand } = await page();
  await back();
  await press(words(YES));
  const refused = refusal("not-written", "a spreadsheet has the other open");
  await ends(looks(look({ refused, written: true }), 2));
  await stand(SOME_ANSWERED);
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent(words("co_authors.look.partly"));
  expect(alert).toHaveTextContent("a spreadsheet has the other open");
  expect(yes()).toBeNull();
  expect(screen.queryByText(words("co_authors.file.see"))).toBeNull();
});

test("what is written beside a yes is shown before it is recorded", async () => {
  const { back } = await page();
  const note = "right, but the table says 41";
  await back(look({ files: [returned({ answers: [given({ note })] })] }));
  const see = screen.getByRole("list", { name: words("co_authors.file.see") });
  expect(within(see).getByText(note)).toBeInTheDocument();
  expect(yes()).toBeInTheDocument();
});

const approves = (key: string) => words(`co_authors.approves.${key}`);

test("an approval of the paper is shown apart from the answers, before the yes that records it", async () => {
  const { back } = await page();
  await back(look({ files: [returned({ answers: [], approval: approval() })] }));
  const file = screen.getByRole("article");
  expect(file).toHaveTextContent(approves("title"));
  expect(file).toHaveTextContent("December 30, 2026");
  expect(file).toHaveTextContent(approves("as_it_is"));
  expect(file).toHaveTextContent(approves("yes"));
  // It is all that the file has, and it is something to record.
  expect(screen.queryByText(words("co_authors.look.nothing"))).toBeNull();
  expect(yes()).toBeInTheDocument();
});

test("a file with no approval says nothing of one", async () => {
  const { back } = await page();
  await back();
  expect(screen.getByRole("article")).not.toHaveTextContent(approves("title"));
});

test("an approval of an earlier version is said to be that, before the yes and after it", async () => {
  const { back, ends, press, stand } = await page();
  const files = [returned({ answers: [], approval: approval({ became: "earlier" }) })];
  await back(look({ files }));
  expect(screen.getByRole("article")).toHaveTextContent(approves("earlier"));
  expect(screen.getByRole("article")).not.toHaveTextContent(approves("as_it_is"));
  await press(words(YES));
  await ends(looks(look({ files, written: true }), 1));
  await stand(SOME_ANSWERED);
  expect(screen.getByRole("heading", { name: words("co_authors.look.recorded") })).toBeVisible();
  expect(screen.getByRole("article")).toHaveTextContent(approves("earlier"));
  expect(screen.getByRole("article")).toHaveTextContent(approves("on_record"));
  expect(screen.getByRole("article")).not.toHaveTextContent(approves("yes"));
});

test.each(["already", "stands", "not-recorded"] as const)(
  "one that is not put on record (%s) is told with why, and alone it asks for no yes",
  async (became) => {
    const { back } = await page();
    const why = "the file comes from no page made here";
    await back(look({ files: [returned({ answers: [], approval: approval({ became, why }) })] }));
    const file = screen.getByRole("article");
    expect(file).toHaveTextContent(approves(became.replace("-", "_")));
    expect(within(file).getByText(why)).toHaveAttribute("data-from", "engine");
    expect(file).not.toHaveTextContent(approves("yes"));
    expect(yes()).toBeNull();
  },
);

test("one that could not be written is not said to be recorded, though the answers are", async () => {
  const { back, ends, press, stand } = await page();
  await back(look({ files: [returned({ approval: approval() })] }));
  await press(words(YES));
  const why = "the file could not be written";
  const files = [returned({ approval: approval({ became: "not-recorded", why }) })];
  await ends(looks(look({ files, written: true })));
  await stand(SOME_ANSWERED);
  const file = screen.getByRole("article");
  expect(file).toHaveTextContent(approves("not_recorded"));
  expect(file).toHaveTextContent(why);
  expect(file).not.toHaveTextContent(approves("on_record"));
});

test("notes that could not be written are not said to be recorded", async () => {
  const { back, ends, press, stand } = await page();
  await back(look({ files: [returned({ answers: [], comments: [NOTED] })] }));
  await press(words(YES));
  const refused = "the record is open in another program";
  const comments = [{ ...NOTED, filed: [], already: 0, reworded: [], refused }];
  await ends(looks(look({ files: [returned({ answers: [], comments })], written: true }), 1));
  await stand(NOBODY_YET);
  expect(screen.queryByRole("heading", { name: words("co_authors.look.recorded") })).toBeNull();
  expect(screen.getByRole("alert")).toHaveTextContent(words("co_authors.look.not_recorded"));
  expect(screen.getByRole("article")).toHaveTextContent(refused);
});

test("a change since it was shown is said, and the yes is asked for again", async () => {
  await STATES["where it changed before the yes"]?.(page);
  expect(screen.getByRole("alert")).toHaveTextContent(words("co_authors.look.changed"));
  expect(screen.queryByText("not as shown")).toBeNull();
  expect(yes()).toBeInTheDocument();
});

test("where nobody knows whether it was recorded, that is said, and it can be looked at again", async () => {
  await STATES["where nobody knows whether it was recorded"]?.(page);
  expect(screen.getByRole("alert")).toHaveTextContent(words("co_authors.look.not_known"));
  expect(yes()).toBeNull();
  expect(screen.getByRole("button", { name: words("co_authors.look.again") })).toBeEnabled();
});

test("a file is named by its whole path, or chosen", async () => {
  const { last, press, user } = await page();
  const field = screen.getByLabelText(new RegExp(`^${words("co_authors.back_from.file")}`));
  await press(words("co_authors.back_from.run"));
  expect(field).toHaveFocus();
  expect(field).toHaveAccessibleDescription(expect.stringContaining(words("wrong.missing")));
  await user.type(field, "ada.json");
  expect(field).toHaveAccessibleDescription(expect.stringContaining(words("wrong.not-whole")));
  await user.clear(field);
  await press(/^Choose a file/);
  await waitFor(() => expect(field).toHaveValue(BACK));
  await press(words("co_authors.back_from.run"));
  await act(settled);
  expect(last()?.values).toMatchObject({ verb: "import", answers: [BACK], dry_run: true });
  expect(field).toHaveValue("");
});

test("a Word file leads to the engine's tool for it, with the file filled in", async () => {
  const { drops, jobs, leads, press } = await page();
  await drops("C:\\back\\paper.docx");
  expect(jobs).toHaveLength(3);
  await press(words("findings.tool", { command: "import" }));
  expect(leads).toHaveBeenCalledWith(IMPORTS, { document: "C:\\back\\paper.docx" });
});

test("with an engine that takes no Word file, it is said and leads nowhere", async () => {
  const { drops } = await page(NOBODY_YET, { importing: false });
  await drops("C:\\back\\paper.docx");
  expect(screen.queryByRole("button", { name: /import/ })).toBeNull();
});

test("where each stands is one line of facts for each, and what they said is wrong comes after", async () => {
  await page(SOME_ANSWERED);
  const list = screen.getByRole("list", { name: words("co_authors.stands.title") });
  const [ada, blaise, cleo] = within(list).getAllByRole("listitem");
  expect(ada).toHaveTextContent("Their page was made on: December 29, 2026");
  expect(ada).toHaveTextContent("Their answers: Right: 7. Wrong: 1.");
  expect(ada).toHaveTextContent("3 comments of theirs on the paper. 2 wait for an answer.");
  expect(ada).toHaveTextContent("They approved the paper as it is. (December 30, 2026)");
  expect(ada).toHaveTextContent(words("co_authors.stands.by_page"));
  expect(blaise).toHaveTextContent(words("co_authors.stands.page_gone"));
  expect(blaise).toHaveTextContent(words("co_authors.pages.old"));
  expect(blaise).toHaveTextContent("3 of these answers came from no page made here");
  expect(blaise).toHaveTextContent("They approved an earlier version.");
  expect(blaise).not.toHaveTextContent(words("co_authors.stands.by_page"));
  expect(cleo).toHaveTextContent(words("co_authors.stands.page_none"));
  expect(cleo).toHaveTextContent(words("co_authors.stands.answers_none"));
  expect(cleo).toHaveTextContent("They have not approved the paper.");
  const flags = screen.getByRole("list", { name: words("co_authors.flags") });
  const [first, second] = within(flags).getAllByRole("listitem");
  expect(first).toHaveTextContent("Said by: Ada Example");
  expect(first).not.toHaveTextContent(words("co_authors.stands.claims"));
  expect(second).toHaveTextContent(words("co_authors.stands.claims"));
});

test("whose approval it is, is not said where two authors have one name", async () => {
  const { stand } = await page(null);
  const [first] = APPROVALS;
  if (!first) throw new Error("nobody approved");
  await stand(NOBODY_YET, [first, { ...first, state: "none", approved_on: null, came_by: null }]);
  const list = screen.getByRole("list", { name: words("co_authors.stands.title") });
  expect(list).not.toHaveTextContent(/approved/);
});

test("what is dropped goes to this page while it is shown, and not after", async () => {
  const one = engine();
  const all = new CoAuthors(one.turns, panelOf(one.turns));
  const { unmount } = render(
    <CoAuthorsScreen
      coAuthors={all}
      root={ROOT}
      project={project()}
      documents={{ open: async () => {}, show: async () => {} }}
      choose={{ file: async () => null, folder: async () => null, newFile: async () => null }}
      importing={null}
      open={() => {}}
      back={() => {}}
    />,
  );
  expect(all.here).toBe(all.of(ROOT));
  await act(settled);
  unmount();
  expect(all.here).toBeNull();
});

test("the names of all are those the engine gave", async () => {
  await page();
  for (const name of [ADA, BLAISE, CLEO])
    expect(screen.getAllByText(name)[0]?.closest("[data-from]")).toHaveAttribute(
      "data-from",
      "person",
    );
});
