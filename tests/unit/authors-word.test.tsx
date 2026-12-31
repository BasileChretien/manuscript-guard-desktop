import "vscode-jsonrpc/node";
import { act, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, expect, test } from "vitest";
import { i18n } from "../../src/i18n/index.ts";
import { NOTHING_SAID } from "../support/ai-use.ts";
import { INVENTED, notTranslated } from "../support/invented-language.ts";
import { against, claim, point, ROOT, round, said, unsure } from "../support/respond.ts";
import { answering, shown } from "../support/respond-page.tsx";

const SAY = "An author says that these words are new";
const BLAISE = "Blaise Sample";
const FINDING = "G13/round-1/0123456789ab";
const UNSURE = claim({ unsure: unsure() });
const SIGNED = claim({ unsure: unsure({ signed: { by: BLAISE, on: "2026-12-31" } }) });
const now = (state: string, ...claims: object[]) => {
  const points = [point("1.1", { state, claims, response: "We now say it." })];
  return said([round(1, { reviewers: [{ id: "reviewer-1", points }] })]);
};
const how = () =>
  within(shown()).getByRole("region", { name: "How keeping the author’s word goes" });
const asks = () => screen.getByRole("alertdialog");

/** The page with one change that the engine is not sure of, and the names of the authors asked for. */
async function asked(authors: string[] | null = NOTHING_SAID.authors, one: object = UNSURE) {
  const app = await answering(now("refused", one));
  await app.press(SAY);
  expect(app.runs().at(-1)?.params).toMatchObject({ values: { ai_use: true, json: true } });
  const schema = "manuscript-guard/ai-use/1";
  if (authors) await app.ends("review", { schema, ...NOTHING_SAID, authors });
  return app;
}
type App = Awaited<ReturnType<typeof asked>>;
/** An author is chosen, and the question is there. */
async function chosen(app: App, name = BLAISE) {
  await app.user.click(screen.getByRole("button", { name: /Who says so/ }));
  await app.user.click(await screen.findByRole("option", { name }));
  await app.press("Go on");
}

afterEach(() => i18n.changeLanguage("en"));

test("an author gives their word on a yes to all they say, and the answer then rests on it", async () => {
  const app = await asked();
  await chosen(app);
  const count = app.runs().length;
  expect(asks()).toHaveAccessibleName(`Say this in the name of ${BLAISE}?`);
  expect(asks()).toHaveTextContent("Only that person can say so.");
  expect(within(asks()).getByText("We counted each case twice.")).toBeVisible();
  expect(within(asks()).getByText("We counted cases twice.")).toBeVisible();
  // Nothing is said in anybody's name before the yes.
  expect(app.runs()).toHaveLength(count);
  await app.user.click(within(asks()).getByRole("button", { name: "Yes, I say so" }));
  expect(app.runs().at(-1)?.params).toEqual({
    ...{ command: "sign", folder: ROOT, values: { finding: FINDING, as_: BLAISE } },
  });
  await app.prints(`${BLAISE}, any author, signed off`, "stdout");
  await app.ends("sign", null);
  expect(how()).toHaveTextContent(`The word of ${BLAISE} is kept in the project.`);
  await app.ends("respond", now("answered", SIGNED));
  expect(within(shown()).getByText(`${BLAISE}, 2026-12-31`)).toBeVisible();
  expect(screen.queryByRole("button", { name: SAY })).toBeNull();
  // The button went with the doubt, and the focus is not lost.
  expect(how()).toHaveFocus();
});

const VALUE = "The mean age, was {{results.age.mean}} years.";
const PRINTED = "The mean age, was 63.4 years.";
const found = (context: string) => [
  against("quoted-text-unsure", "Whether it is new cannot be told.", context),
];

test.each([
  ["as the engine fills it in", claim({ quote: VALUE, unsure: unsure({ filled: PRINTED }) })],
  ["as its finding has it", claim({ quote: VALUE, unsure: unsure(), findings: found(PRINTED) })],
])("an author is shown the number that they vouch for, %s", async (_, one) => {
  await chosen(await asked(NOTHING_SAID.authors, one));
  expect(within(asks()).getByText(PRINTED)).toBeVisible();
  expect(asks()).not.toHaveTextContent("{{");
});

test("nobody is asked to vouch for words with a value that the app knows in part alone", async () => {
  const one = claim({ quote: VALUE, unsure: unsure(), findings: found("x".repeat(140)) });
  await answering(now("refused", one));
  expect(screen.queryByRole("button", { name: SAY })).toBeNull();
  expect(shown()).toHaveTextContent("asks nobody to vouch for words that it cannot show");
});

test("a no says nothing, and who closes the question has said no", async () => {
  const app = await asked();
  await chosen(app);
  const count = app.runs().length;
  await app.user.click(within(asks()).getByRole("button", { name: "Not now" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  await app.press("Go on");
  await app.user.keyboard("{Escape}");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(app.runs()).toHaveLength(count);
});

test("nobody is asked before an author is chosen", async () => {
  const app = await asked();
  await app.press("Go on");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByText("This is needed.")).toBeVisible();
  expect(screen.getByRole("button", { name: /Who says so/ })).toHaveFocus();
});

test("a refusal is in the engine's words, and the doubt is still there", async () => {
  const app = await asked();
  await chosen(app);
  await app.user.click(within(asks()).getByRole("button", { name: "Yes, I say so" }));
  await app.prints(`no finding ${FINDING} stands to be signed off`);
  await app.ends("sign", null, 2);
  await app.ends("respond", now("refused", UNSURE), 1);
  expect(how()).toHaveTextContent("Nothing was kept. What the engine says of it is below.");
  expect(how()).toHaveTextContent(`no finding ${FINDING} stands to be signed off`);
  expect(screen.getByRole("button", { name: SAY })).toBeVisible();
});

test("a paper that names no author has nobody to say it, and why the names are not there is said", async () => {
  const app = await asked([]);
  expect(screen.getByText(/^The file authors\.yaml names no author yet/)).toBeVisible();
  expect(app.runs().filter(({ params }) => params.command === "sign")).toHaveLength(0);
});

test("where the names cannot be read the page says so, with what the engine said", async () => {
  const app = await asked(null);
  expect(screen.getByText("The names of the authors are being read.")).toBeVisible();
  await app.prints("authors.yaml: line 3 is not YAML");
  await app.ends("review", null, 2);
  const told = await screen.findByText(/^The names of the authors could not be read\./);
  expect(told).toHaveTextContent("authors.yaml: line 3 is not YAML");
});

test("what was begun for one change is not there for the next once that is taken out", async () => {
  const other = claim({ quote: "We asked again.", unsure: unsure({ finding: "G13/round-1/ab" }) });
  const app = await answering(now("refused", UNSURE, other));
  const [first] = screen.getAllByRole("button", { name: SAY });
  await app.user.click(first as HTMLElement);
  await app.ends("review", { schema: "manuscript-guard/ai-use/1", ...NOTHING_SAID });
  expect(screen.getAllByRole("button", { name: /Who says so/ })).toHaveLength(1);
  // A co-author takes it out in the round's file.
  await app.changes();
  await app.ends("respond", now("refused", other), 1);
  expect(within(shown()).getByText("We asked again.")).toBeVisible();
  expect(screen.queryByRole("button", { name: /Who says so/ })).toBeNull();
});

test("nothing is asked of a change that is new for sure, or by a word that is there", async () => {
  await answering(now("answered", claim(), SIGNED));
  expect(screen.queryByRole("button", { name: SAY })).toBeNull();
});

test("the page is in the person's language, and has no fault that axe finds", async () => {
  const app = await asked();
  const audit = async () => {
    const { violations } = await axe.run(app.view.baseElement as HTMLElement, {
      rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
    });
    return violations;
  };
  expect(await audit()).toEqual([]);
  await chosen(app);
  expect(await audit()).toEqual([]);
  await act(() => i18n.changeLanguage(INVENTED));
  await waitFor(() => expect(notTranslated(app.view.baseElement as HTMLElement)).toEqual([]));
});
