import { act, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, test } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import {
  AUDIT,
  auditing,
  CHECK,
  CONFIDENTIAL,
  FOLDER,
  FOUND,
  label,
  put,
  REVISED,
  type Ready,
  radio,
  reviewing,
  run,
  WITH_AUDIT,
  words,
} from "../support/audit-page.tsx";
import { INVENTED, notTranslated } from "../support/invented-language.ts";

/** The folder of the paper, as Windows shows it. */
const IN = "C:\\reviews\\Review A";
/** One line of a comparison, as the engine gives it. */
const line = (section: string | null, code: string, message: string, more = {}) => ({
  ...{ gate: "compare", section, code, message, severity: "info", mark: null, route: null },
  ...{ path: "C:/reviews/v2.docx", key: message },
  ...more,
});
const COMPARED = {
  ok: true,
  findings: [
    line("Versions", "version-read", "read as Word"),
    line("Sections", "section-same", "the section 'Abstract': the same in both versions"),
    line("Sections", "section-changed", "the section 'Methods': changed"),
    line("Tables", "table-changed", "Table 1, row 'Others': '24' in v1, '25' in v2"),
    line("v2 audited", "sum-off", "the rows add up to 119", {
      ...{ gate: "audit", severity: "fail", mark: "stood in v1" },
      route: { skill: "paper-audit", command: ["check"], who: "agent" },
    }),
    line("v2 audited", "ci-p", "P is above 0.05", {
      ...{ gate: "audit", severity: "warn", mark: "new in v2" },
    }),
    line("Response letter", "quote-new-in-v2", "the quotation: new as quoted"),
    line("Response letter", "quote-in-neither", "the quotation: in neither version", {
      severity: "warn",
    }),
    line("Your comments", "comment-named", "comment 1: it names Table 1"),
    line("Your comments", "comment-quote-unchanged", "comment 2: the passage is unchanged", {
      severity: "warn",
    }),
    line("Your comments", "comment-not-matched", "comment 3: not matched; read it"),
  ],
};

/** The page of a paper that a journal sent, once its revised version is in its folder. */
const revising = () => reviewing(REVISED);
const compare = async (app: Ready, count = 1) => {
  await app.press(words("audit.again.run"));
  await waitFor(() => expect(app.runs()).toHaveLength(count));
};
async function compared(json: object = COMPARED, exit = 0) {
  const app = await revising();
  await compare(app);
  await app.ends({ json, exit });
  return app;
}
/** What is said under one heading, in its order. */
const under = (part: string) => {
  const heading = new RegExp(`^${words(`audit.again.parts.${part}`)}`);
  const summary = screen.getByText(heading, { selector: "summary" });
  const details = summary.closest("details") as HTMLDetailsElement;
  const says = [...details.querySelectorAll(".finding-says")].map((one) => one.textContent);
  return { details, says };
};

const SCREENS: Record<string, () => Promise<Ready>> = {
  "the form for a revised version": revising,
  "a comparison": async () => {
    const app = await revising();
    await compare(app);
    const params = { id: app.runs()[0]?.id, step: "differences", done: 0, total: 0 };
    await app.says({ method: "job/step", params });
    await screen.findByText(new RegExp(words("audit.again.steps.differences")));
    return app;
  },
  "what a comparison found": () => compared(),
  "the form for the newest version while the two are read": async () => {
    const app = await revising();
    await compare(app);
    await app.user.click(radio("audit.way.alone"));
    return app;
  },
  "an audit whose files went with the comparison after it": async () => {
    const app = await revising();
    await app.user.click(radio("audit.way.alone"));
    await run(app);
    await app.ends({ json: FOUND });
    await app.user.click(radio("audit.way.again"));
    await compare(app, 2);
    await app.ends({ json: COMPARED });
    await app.user.click(radio("audit.way.alone"));
    return app;
  },
};

afterEach(() => i18n.changeLanguage("en"));

describe.each(Object.entries(SCREENS))("%s", (_, reach) => {
  test("is drawn, and a screen reader can use it", async () => {
    await reach();
    const { violations } = await axe.run(document.body, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(violations.map((one) => [one.id, one.nodes.map((node) => node.html)])).toEqual([]);
  });

  test("says nothing that is neither in the catalogue nor marked", async () => {
    i18n.addResourceBundle(INVENTED, "app", {}, true, false);
    await i18n.changeLanguage(INVENTED);
    await reach();
    expect(notTranslated(document.body)).toEqual([]);
  });
});

describe("the form", () => {
  test("asks nothing of a version where there is one, and compares by itself from two on", async () => {
    const app = await reviewing();
    expect(screen.queryByRole("radiogroup", { name: words("audit.way.ask") })).toBeNull();
    expect(label("audit.lookup")).toBeInTheDocument();
    app.view.unmount();
    await revising();
    expect(radio("audit.way.again")).toBeChecked();
    // A comparison has no lookup.
    expect(screen.queryByLabelText(new RegExp(`^${words("audit.lookup")}`))).toBeNull();
    expect(screen.getByText(words("audit.again.stays"))).toBeInTheDocument();
  });

  test("has the two compared in their folder, where the engine finds them, and sends nothing", async () => {
    const app = await revising();
    await compare(app);
    expect(app.runs()[0].params).toEqual({
      command: "compare",
      folder: FOLDER,
      values: { old: FOLDER, json: true, report_draft: "C:/temp/draft.docx" },
    });
    expect(app.files.make).toHaveBeenLastCalledWith(FOLDER);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  test("has the newest read by itself where the person says so", async () => {
    const app = await revising();
    await app.user.click(radio("audit.way.alone"));
    await run(app);
    expect(app.runs()[0].params).toMatchObject({ command: "audit", values: { paper: [FOLDER] } });
    // Its name is that of the newest version, and a Word file can have comments.
    await app.ends({ json: FOUND });
    await app.press("Start my report");
    expect(app.files.save).toHaveBeenLastCalledWith("draft", "v2 - my report", FOLDER);
    expect(app.runs()[0].params.values).toHaveProperty("commented");
  });

  test("offers no option that would take the report from the app", async () => {
    await revising();
    for (const own of ["--json", "--out", "--report-draft"]) {
      expect(document.body).not.toHaveTextContent(own);
    }
    // There is no other, so nothing is folded away.
    expect(screen.queryByText(words("audit.more"))).toBeNull();
  });

  test("is not there where the engine compares nothing", async () => {
    const document = { ...WITH_AUDIT, commands: [CHECK, AUDIT, CONFIDENTIAL] };
    const app = await auditing(document, "theirs");
    await put(app, "audit.paper", "C:/papers/theirs.pdf");
    await put(app, "audit.keep.place", "C:/reviews");
    await app.press(words("audit.keep.run"));
    await app.tells(1, REVISED);
    expect(screen.queryByRole("radiogroup", { name: words("audit.way.ask") })).toBeNull();
    expect(screen.getByRole("button", { name: words("audit.run") })).toBeInTheDocument();
  });
});

describe("what a comparison found", () => {
  test("begins with the person's own comments, in their order, and judges none", async () => {
    await compared();
    const headings = [...document.querySelectorAll("details > summary")].map(
      (one) => one.textContent ?? "",
    );
    const order = ["comments", "letter", "audited", "tables", "sections", "versions"];
    const at = order.map((part) =>
      headings.findIndex((one) => one.startsWith(words(`audit.again.parts.${part}`))),
    );
    expect(at).not.toContain(-1);
    expect(at).toEqual(at.toSorted((one, other) => one - other));
    const { details, says } = under("comments");
    expect(says.map((one) => one?.slice(0, 9))).toEqual(["comment 1", "comment 2", "comment 3"]);
    expect(details).toHaveTextContent(words("audit.again.yours"));
    expect(details.querySelector("summary")).toHaveTextContent("(3 lines)");
    expect(details.querySelector("summary")).toHaveTextContent("To look at (1)");
    // What has nothing to say has no heading.
    expect(screen.queryByText(new RegExp(words("audit.again.parts.figures")))).toBeNull();
  });

  test("opens with what a reviewer comes for, and folds what changed", async () => {
    await compared();
    const open = Object.fromEntries(
      ["comments", "letter", "audited", "tables", "sections", "versions"].map((part) => [
        part,
        under(part).details.open,
      ]),
    );
    expect(open).toEqual({
      ...{ comments: true, letter: true, audited: true },
      ...{ tables: false, sections: false, versions: false },
    });
    // The gravest of the letter first.
    expect(under("letter").says).toEqual([
      "the quotation: in neither version",
      "the quotation: new as quoted",
    ]);
  });

  test("tells what the version before had too from what it did not have in these words", async () => {
    await compared();
    const { details, says } = under("audited");
    expect(says).toEqual(["P is above 0.05", "the rows add up to 119"]);
    const before = within(details)
      .getByText(/stood in the version before/)
      .closest("details");
    expect(before).toHaveTextContent("the rows add up to 119");
    expect(before).not.toHaveTextContent("P is above 0.05");
    expect(details).toHaveTextContent(
      "1 of these was not found in the version before in the same words.",
    );
  });

  test("calls none of them new: a line that moved gives an old one other words", async () => {
    const moved = [12, 30, 41].map((at) =>
      line("v2 audited", "ci-p", `line ${at}: P is above 0.05`, { mark: "new in v2" }),
    );
    await compared({ ...COMPARED, findings: moved });
    const { details } = under("audited");
    expect(details).toHaveTextContent("3 of these were not found in the version before");
    expect(details).toHaveTextContent("Some can be older");
    expect(details.querySelector("p")).not.toHaveTextContent(/\bnew\b/);
  });

  test("says in no heading that something changed, or how many things there are", async () => {
    await compared({
      ...COMPARED,
      findings: [
        line("Tables", "displays-not-compared", "the tables are not compared: v2 is a PDF"),
        ...["Table 1", "Table 2", "Results"].map((name) =>
          line("Your comments", "comment-named", `comment 1: it names ${name}`),
        ),
        line("Your comments", "comment-named", "comment 2: it names Introduction"),
      ],
    });
    const heading = (part: string) => under(part).details.querySelector("summary")?.textContent;
    expect(heading("tables")).toBe("The tables (1 line)");
    expect(heading("comments")).toBe("Your own comments (4 lines)");
    const parts = ["claims", "tables", "figures", "numbers", "sections"];
    for (const part of parts) expect(words(`audit.again.parts.${part}`)).not.toMatch(/chang/i);
  });

  test("says which two files it is about", async () => {
    await compared();
    const files = screen.getByRole("list", { name: words("audit.again.v1_v2") });
    const [old, revised] = within(files).getAllByRole("listitem");
    expect(old).toHaveTextContent(`${words("audit.again.v1")} ${IN}\\version-1\\theirs.docx`);
    expect(revised).toHaveTextContent(`${words("audit.again.v2")} ${IN}\\version-2\\v2.docx`);
  });

  test("sets apart that in which nothing it compared has changed", async () => {
    await compared();
    const { details, says } = under("sections");
    expect(says[0]).toMatch(/Methods/);
    const same = within(details).getByText(/nothing that was compared has changed$/, {
      selector: "summary",
    });
    expect(same.closest("details")).toHaveTextContent("Abstract");
    expect(same.closest("details")).not.toHaveTextContent("Methods");
  });

  test("does not say of a figure that it is the same, whose picture nobody compared", async () => {
    const says = "Figure 1: its caption is the same in both versions (its picture is not compared)";
    await compared({ ...COMPARED, findings: [line("Figures", "figure-same", says)] });
    const { details } = under("figures");
    const [heading, folded] = details.querySelectorAll("summary");
    // Nobody opens a part of 0 lines, and what is said of the picture is inside.
    expect(heading?.textContent).toBe("The figures (1 line)");
    expect(folded?.textContent).toBe("1 in which nothing that was compared has changed");
    expect(details).toHaveTextContent("its picture is not compared");
  });

  test("names no skill of an AI agent, whatever the engine gives", async () => {
    await compared();
    expect(document.body).not.toHaveTextContent(words("findings.skill"));
    expect(document.body).toHaveTextContent("the rows add up to 119");
  });

  test("leaves nothing out that the app has no heading for", async () => {
    const more = [line("Appendices", "appendix-new", "an appendix"), line(null, "odd", "odd one")];
    await compared({ ...COMPARED, findings: [...COMPARED.findings, ...more] });
    const says = [...document.querySelectorAll(".finding-says")].map((one) => one.textContent);
    expect(says).toHaveLength(COMPARED.findings.length + 2);
    expect(new Set(says)).toEqual(
      new Set([...COMPARED.findings, ...more].map((one) => one.message)),
    );
    expect(screen.getByText("Appendices")).toHaveAttribute("data-from", "engine");
  });

  test("has the start of a report to save, under the name of the revised version", async () => {
    const app = await compared();
    expect(screen.getByText(words("audit.quote_it"))).toBeInTheDocument();
    await app.press("Start my report");
    expect(app.files.save).toHaveBeenCalledWith("draft", "v2 - my report", FOLDER);
    // The engine makes no other file of a comparison.
    expect(screen.queryByRole("button", { name: words("audit.save_report") })).toBeNull();
  });

  test("is not there where the engine could not read a version, and it says why", async () => {
    const app = await compared({ ok: false, error: "v1.docx is no Word file", details: [] }, 2);
    expect(document.body).toHaveTextContent("v1.docx is no Word file");
    expect(screen.queryByText(words("audit.again.found"))).toBeNull();
    expect(screen.queryByRole("button", { name: "Start my report" })).toBeNull();
    expect(app.runs()).toHaveLength(1);
  });

  test("is there without a folder for the draft, and says that there is none to save", async () => {
    const app = await revising();
    app.files.make.mockRejectedValueOnce({ code: "no-folder", quoted: "Access is denied." });
    await compare(app);
    expect(app.runs()[0].params.values).not.toHaveProperty("report_draft");
    await app.ends({ json: COMPARED });
    expect(screen.getByText("Access is denied.")).toBeInTheDocument();
    expect(under("comments").says).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "Start my report" })).toBeNull();
  });
});

test("a comparison audits each version, and says those steps in the app's words too", async () => {
  const app = await revising();
  await compare(app);
  const { id } = app.runs()[0];
  for (const [step, says] of [
    ["before", "audit.again.steps.before"],
    ["numbers", "audit.steps.numbers"],
  ] as const) {
    await app.says({ method: "job/step", params: { id, step, done: 0, total: 0 } });
    expect(await screen.findByText(new RegExp(words(says)))).toBeInTheDocument();
  }
});

describe("a comparison and an audit", () => {
  test("do not run at once, and the page says which it waits for", async () => {
    const app = await revising();
    await compare(app);
    await app.user.click(radio("audit.way.alone"));
    expect(screen.getByText(words("audit.waits"))).toBeInTheDocument();
    await app.press(words("audit.run"));
    expect(app.files.make).toHaveBeenCalledTimes(1);
    expect(app.runs()).toHaveLength(1);
    await app.ends({ json: COMPARED });
    expect(screen.queryByText(words("audit.waits"))).toBeNull();
    await run(app, 2);
  });

  test("asked for twice at one moment, run once: the second would empty the folder of the first", async () => {
    const app = await reviewing();
    await run(app);
    await app.ends({ json: FOUND });
    const last = app.audit.last(AUDIT);
    if (!last) throw new Error("nothing was audited");
    await act(async () => {
      await Promise.all([app.audit.start(AUDIT, last), app.audit.start(AUDIT, last)]);
    });
    expect(app.files.make).toHaveBeenCalledTimes(2);
    expect(app.runs()).toHaveLength(2);
  });

  test("have the lookup of the one wait while the other reads", async () => {
    const app = await revising();
    await app.user.click(radio("audit.way.alone"));
    await app.user.click(label("audit.lookup"));
    await run(app);
    await app.ends({ json: FOUND });
    const lookUp = () => screen.getByRole("button", { name: words("audit.look_up") });
    expect(lookUp()).not.toHaveAttribute("aria-disabled", "true");
    await app.user.click(radio("audit.way.again"));
    await compare(app, 2);
    await app.user.click(radio("audit.way.alone"));
    expect(lookUp()).toHaveAttribute("aria-disabled", "true");
    await app.user.click(lookUp());
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  test("keep what each found, and offer the files of the last alone", async () => {
    const app = await revising();
    await app.user.click(radio("audit.way.alone"));
    await run(app);
    await app.ends({ json: FOUND });
    await app.user.click(radio("audit.way.again"));
    expect(screen.queryByText("the rows add up to 119")).toBeNull();
    await compare(app, 2);
    await app.ends({ json: COMPARED });
    await app.user.click(radio("audit.way.alone"));
    // One would be saved under the name of the other: both have the start of a report.
    expect(screen.getByText("the rows add up to 119")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start my report" })).toBeNull();
    expect(screen.getByText(words("audit.files_went"))).toBeInTheDocument();
    await app.user.click(radio("audit.way.again"));
    expect(under("comments").says).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Start my report" })).toBeInTheDocument();
  });
});
