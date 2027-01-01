import "vscode-jsonrpc/node";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, test } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { PROVIDERS } from "../support/keys.ts";
import { StandInStore } from "../support/letters.ts";
import { FOLDER, type Opened, opened, words } from "../support/panel-page.tsx";
import { panelParts } from "../support/panel-parts.ts";
import { digest } from "../support/panel-rounds.ts";
import { OUTSIDER, PANEL, STARTER, UNWRITTEN } from "../support/panel-who.ts";

const section = () => within(screen.getByRole("region", { name: words("who.title") }));
const reviewer = (name: string) => {
  const one = section().getByRole("heading", { name, level: 4 }).closest("li");
  if (!one) throw new Error(`no ${name}`);
  return within(one);
};
const answer = (panel: object) => ({ result: { exit: 0, line: [], json: panel } });

/** The person asks who reads, and the engine says it. */
async function shown(panel: object = PANEL, given: Parameters<typeof opened> = []) {
  const page = await opened(...given);
  await page.names();
  await page.press(words("who.show"));
  await page.answers(answer(panel));
  return page;
}
const last = ({ runs }: Opened) => runs().at(-1).params.values;

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage("en");
});

test("each reviewer is there with what they look at, and who has read as them", async () => {
  await shown();
  expect(section().getByText(PANEL.file)).toBeVisible();
  const statistics = reviewer("Statistician");
  expect(statistics.getByText("Whether the numbers follow.")).toBeVisible();
  const [wei, model] = statistics.getAllByRole("listitem");
  expect(wei).toHaveTextContent(`Li Wei ${words("who.has_read")}`);
  expect(model).toHaveTextContent(`lab/a-model ${words("who.not_yet")}`);
  // Somebody has read as them, so what they look at stays.
  expect(statistics.getByText(words("who.is_read"))).toBeVisible();
  expect(statistics.queryByRole("button", { name: /^Change the words/ })).toBeNull();
  expect(statistics.queryByRole("button", { name: /^Take this reviewer out/ })).toBeNull();
  expect(reviewer("門外漢").getByText(words("who.everybody"))).toBeVisible();
});

test("a round that is not written says so, and is begun with one press", async () => {
  const page = await shown(UNWRITTEN);
  expect(section().getByText(words("who.not_written.before", { before: 1 }))).toBeVisible();
  // Nobody can read for a round that is not there.
  expect(section().queryByRole("button", { name: /^Read the paper as/ })).toBeNull();
  await page.press(words("who.start"));
  expect(last(page)).toMatchObject({ start: true, from_: "before", panel_digest: "none" });
  await page.answers(answer(PANEL));
  expect(section().getByRole("status")).toHaveTextContent(words("who.written.start"));
  expect(section().getAllByRole("button", { name: /^Read the paper as/ })).toHaveLength(2);
});

test("a round can begin with the engine's own reviewers instead", async () => {
  const page = await shown(UNWRITTEN);
  await page.press(words("who.instead.starter"));
  await page.answers(answer(STARTER));
  expect(section().getByText(words("who.not_written.starter"))).toBeVisible();
  await page.press(words("who.start"));
  expect(last(page)).toMatchObject({ from_: "starter" });
});

describe("a reviewer", () => {
  test("is added in the person's own words, and what is missing is said", async () => {
    const page = await shown();
    await page.press(words("who.add"));
    const form = within(screen.getByRole("form", { name: words("who.add") }));
    const field = (key: string) => form.getByLabelText(words(`who.words.${key}`));
    expect(field("role")).toHaveFocus();
    await page.user.type(field("role"), "統計家");
    const count = page.runs().length;
    await page.press(words("who.add_do"));
    expect(field("remit")).toHaveFocus();
    expect(form.getByText(words("wrong.missing"))).toBeVisible();
    expect(page.runs()).toHaveLength(count);
    await page.user.type(field("remit"), "The counts.");
    await page.press(words("who.add_do"));
    expect(last(page)).toEqual({
      ...{ panel: true, json: true, round: 2, panel_digest: digest("a") },
      ...{ reviewer: "reviewer-3", role: "統計家", remit: "The counts." },
    });
    await page.answers(answer(PANEL));
    expect(screen.queryByRole("form", { name: words("who.add") })).toBeNull();
    expect(section().getByRole("button", { name: words("who.add") })).toHaveFocus();
  });

  test.each([
    ["the engine refuses it", false, () => words("who.refused.engine")],
    ["a begun reading cannot be read", true, () => words("who.refused.unread")],
  ])("is not added where %s, and that is said once, in the form", async (_, isUnread, says) => {
    const store = new StandInStore();
    if (isUnread) store.kept.set(FOLDER, "{");
    const reading = { ...panelParts().reading, store };
    const page = await shown(PANEL, [undefined, undefined, { reading }]);
    await page.press(words("who.add"));
    const form = within(screen.getByRole("form", { name: words("who.add") }));
    await page.user.type(form.getByLabelText(words("who.words.remit")), "The counts.");
    await page.press(words("who.add_do"));
    if (!isUnread) {
      await page.answers({ result: { exit: 2, line: [], json: null } });
      await page.answers(answer(PANEL));
    }
    expect(await form.findByRole("alert")).toHaveTextContent(says());
    expect(screen.getAllByText(says())).toHaveLength(1);
    expect(form.getByLabelText(words("who.words.remit"))).toHaveValue("The counts.");
    expect(page.runs().some(({ params }) => "remit" in params.values)).toBe(!isUnread);
  });

  test("whose change is refused keeps what was typed, and says why", async () => {
    const page = await shown();
    await page.press(words("who.change_for", { reviewer: "門外漢" }));
    const remit = () => screen.getByLabelText(words("who.words.remit"));
    await page.user.type(remit(), " Or too long.");
    await page.press(words("who.save"));
    const { id } = page.runs().at(-1);
    await page.says({
      ...{ method: "job/output", params: { id, stream: "stderr", text: "It has changed." } },
    });
    await page.answers({ result: { exit: 2, line: [], json: null } });
    await page.answers(answer(PANEL));
    expect(remit()).toHaveValue("What is not explained. Or too long.");
    expect(reviewer("門外漢").getByRole("alert")).toHaveTextContent(
      `${words("who.refused.engine")} It has changed.`,
    );
  });

  test("is taken out only after a second yes", async () => {
    const page = await shown();
    const count = page.runs().length;
    await page.press(words("who.out_for", { reviewer: "門外漢" }));
    expect(page.runs()).toHaveLength(count);
    await page.press(words("who.out_yes"));
    expect(last(page)).toMatchObject({ reviewer: "reviewer-2", remove: true });
  });

  test("is read by a person who is named, and by one of the paper's models", async () => {
    const page = await shown();
    const named = words("who.reader.add_for", { reviewer: "門外漢" });
    await page.press(named);
    await page.press(words("who.reader.do"));
    expect(screen.getByLabelText(words("who.reader.person"))).toHaveFocus();
    await page.user.type(screen.getByLabelText(words("who.reader.person")), "Ada Example");
    await page.press(words("who.reader.do"));
    expect(last(page)).toMatchObject({ reviewer: "reviewer-2", read_by: ["Ada Example"] });
    await page.answers(
      answer({
        ...PANEL,
        reviewers: [{ ...OUTSIDER, asked: [{ reader: "Ada Example", read: false }] }],
      }),
    );
    expect(section().getByRole("button", { name: named })).toHaveFocus();
    // One more, beside the first.
    await page.press(named);
    await page.user.click(screen.getByRole("radio", { name: words("who.reader.kinds.model") }));
    await page.press(words("who.reader.show_models"));
    expect(last(page)).toEqual({ providers: true, json: true });
    const model = (reader: string) => ({
      ...{ reader, provider: "ollama", goes: "this-machine", where: "", terms: null },
    });
    await page.answers(
      answer({
        ...PROVIDERS,
        project: FOLDER,
        models: [model("ollama/a:8b"), model("ollama/b:8b")],
      }),
    );
    await page.press(new RegExp(words("who.reader.model")));
    await page.user.click(await screen.findByRole("option", { name: "ollama/b:8b" }));
    await page.press(words("who.reader.do"));
    expect(last(page)).toMatchObject({ read_by: ["Ada Example", "ollama/b:8b"] });
  });

  test("is no longer read by one who is taken off", async () => {
    const page = await shown();
    await page.press(
      words("who.reader.off_for", { reader: "lab/a-model", reviewer: "Statistician" }),
    );
    expect(last(page)).toMatchObject({ reviewer: "statistics", read_by: ["Li Wei"] });
  });
});

test("while the engine does something, nothing more is asked of it", async () => {
  const page = await shown();
  await page.press(words("who.again"));
  const count = page.runs().length;
  for (const name of [
    words("who.again"),
    words("who.read_as_for", { reviewer: "門外漢" }),
    words("who.reader.off_for", { reader: "lab/a-model", reviewer: "Statistician" }),
  ]) {
    expect(section().getByRole("button", { name })).toHaveAttribute("aria-disabled", "true");
    await page.press(name);
  }
  expect(page.runs()).toHaveLength(count);
});

test("a reading that was begun is there after the app was closed, though its reviewer is not", async () => {
  const store = new StandInStore();
  const begun = {
    ...{ round: 1, reviewer: "clinician", role: "Clinician", remit: "The patients." },
    ...{ who: "Li Wei", digest: digest("d"), verdict: null, summary: "" },
    found: [{ key: 1, severity: null, words: "Who?", about: null }],
  };
  store.kept.set(
    FOLDER,
    JSON.stringify({ all: [begun, { ...begun, round: 2, reviewer: "statistics" }] }),
  );
  const { reading } = panelParts();
  const page = await shown(PANEL, [undefined, undefined, { reading: { ...reading, store } }]);
  expect(reviewer("Statistician").getByText(words("who.begun", { count: 1 }))).toBeVisible();
  expect(section().getByText(words("who.others"))).toBeVisible();
  await page.press(words("who.throw_for", { reviewer: "Clinician" }));
  expect(section().getByText(words("who.throw_says"))).toBeVisible();
  await page.press(words("who.drop"));
  await waitFor(() => expect(section().queryByText(words("who.others"))).toBeNull());
  expect(section().getByRole("button", { name: /^Go on with this reading/ })).toBeVisible();
});

test("every word of it is in the catalogue, and a screen reader can go through it", async () => {
  await i18n.changeLanguage(INVENTED);
  const page = await shown(UNWRITTEN);
  await page.press(words("who.add"));
  await page.press(words("who.reader.add_for", { reviewer: "門外漢" }));
  expect(
    notTranslated(section().getByRole("heading", { level: 2 }).closest("section") as Element),
  ).toEqual([]);
  const { violations } = await axe.run(document.body, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toEqual([]);
});
