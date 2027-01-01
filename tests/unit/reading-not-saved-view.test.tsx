// What the panel's page says of a reading of the person's own, where this computer does not let it be read
// or removed, and that nothing of it can be taken for what is said of their answers.

import "vscode-jsonrpc/node";
import { act, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, expect, test } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { StandInStore } from "../support/letters.ts";
import { FOLDER, type Opened, opened, words } from "../support/panel-page.tsx";
import { panelParts } from "../support/panel-parts.ts";
import { digest, TOLD } from "../support/panel-rounds.ts";
import { PANEL } from "../support/panel-who.ts";

const IN_USE = "The file is in use.";
const OTHER = "C:/papers/two";
const STAYS = /could not be removed/;
const UNREAD = /^A reading that was begun is kept on this computer, and could not be read/;

const begun = (reviewer: string) => ({
  ...{ round: 1, reviewer, role: reviewer, remit: "The patients." },
  ...{ who: "Li Wei", digest: digest("d"), verdict: null, summary: "" },
  found: [{ key: 1, severity: null, words: "Who?", about: null }],
});
function withKept(...all: object[]): StandInStore {
  const store = new StandInStore();
  store.kept.set(FOLDER, JSON.stringify({ all }));
  return store;
}
/** The page, with who reads the paper. */
async function shown(store: StandInStore, answers = new StandInStore()) {
  const { reading } = panelParts();
  const page = await opened(undefined, answers, { reading: { ...reading, store } });
  await asks(page, FOLDER);
  return page;
}
async function asks(page: Opened, folder: string) {
  await page.names(folder);
  await page.press(words("who.show"));
  await page.answers({ result: { exit: 0, line: [], json: PANEL } });
}
const drop = async (page: Opened, reviewer: string) => {
  await page.press(words("who.throw_for", { reviewer }));
  await page.press(words("who.drop"));
};
const keep = ({ panel }: Opened) => act(() => panel.readings.keepNow());
/** Everyone can read the page as it is now, and every word of it can be translated. */
async function look() {
  const { violations } = await axe.run(document.body, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  expect(violations.map((one) => [one.id, one.nodes.map((node) => node.html)])).toEqual([]);
  await act(() => i18n.changeLanguage(INVENTED));
  expect(notTranslated(document.body)).toEqual([]);
  await act(() => i18n.changeLanguage("en"));
}

afterEach(() => i18n.changeLanguage("en"));

test("a reading that was thrown away and could not be removed is said to be there, aloud too", async () => {
  const store = withKept(begun("Clinician"));
  const page = await shown(store);
  store.opens(FOLDER, IN_USE);
  await drop(page, "Clinician");
  const said = await screen.findByText(STAYS);
  expect(said).toHaveTextContent(
    /^A reading of yours that is filed or thrown away could not be removed from this computer yet\. The app tries again\. If you close it before that is done, what you threw away may be here again the next time\. The file is in use\.$/,
  );
  expect(said.closest('[role="alert"]')).not.toBeNull();
  await look();
  store.open = null;
  await keep(page);
  expect(screen.queryByText(STAYS)).toBeNull();
});

test("that one of them is still there is said beside another, and at the next paper", async () => {
  const store = withKept(begun("Clinician"), begun("Nurse"));
  const page = await shown(store);
  store.opens(FOLDER, IN_USE);
  await drop(page, "Clinician");
  await keep(page);
  expect(screen.getByText(STAYS)).toHaveTextContent(
    `${words("reading.on_disk.older_not_removed")} ${IN_USE}`,
  );
  await asks(page, OTHER);
  expect(screen.getByText(STAYS)).toHaveTextContent(
    `${words("reading.on_disk.elsewhere_not_removed")} ${FOLDER} ${IN_USE}`,
  );
  await look();
});

test("an earlier copy that cannot be removed is said, here and at the next paper", async () => {
  const store = withKept(begun("Clinician"));
  store.older.set(FOLDER, "older");
  store.open = { letter: "older", says: IN_USE };
  const page = await shown(store);
  await keep(page);
  expect(screen.getByText(STAYS)).toHaveTextContent(
    `${words("reading.on_disk.earlier_not_removed")} ${IN_USE}`,
  );
  await asks(page, OTHER);
  expect(screen.getByText(STAYS)).toHaveTextContent(
    `${words("reading.on_disk.elsewhere_earlier_not_removed")} ${FOLDER} ${IN_USE}`,
  );
});

test("one that could not be read can be thrown away, and is not taken for the answers", async () => {
  const [store, answers] = [new StandInStore(), new StandInStore()];
  for (const one of [store, answers]) one.kept.set(FOLDER, "{");
  const page = await shown(store, answers);
  await page.press(words("wrote.show"));
  await page.answers({ result: { exit: 0, line: [], json: TOLD } });
  const its = screen.getByText(UNREAD);
  expect(screen.getAllByText(/could not be read/, { selector: "p" })).toHaveLength(2);
  const names = screen
    .getAllByRole("button", { name: /could not be read/ })
    .map((one) => one.textContent);
  expect(new Set(names).size).toBe(2);
  await page.press("Throw away the reading that could not be read");
  await look();
  const note = screen.getByText(words("reading.on_disk.discard_says")).closest("div");
  await page.user.click(
    within(note as HTMLElement).getByRole("button", { name: "Yes, throw it away" }),
  );
  expect(its).not.toBeInTheDocument();
  expect(screen.getByText("The reading that could not be read is thrown away.")).toHaveFocus();
  await waitFor(() => expect(store.kept.size).toBe(0));
  expect(answers.kept.size).toBe(1);
  await look();
});
