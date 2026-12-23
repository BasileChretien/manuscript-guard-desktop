import { expect, test } from "vitest";
import { losesQuotes, typed } from "../../src/commands/typed.ts";

test("a command whose parts PowerShell leaves alone is written as it is", () => {
  const line = ["check", "--stage=draft", "--", "C:\\papers\\論文-1.docx"];
  expect(typed(line)).toBe("manuscript-guard check --stage=draft -- C:\\papers\\論文-1.docx");
});

test.each([
  ["my paper.docx", "'my paper.docx'"],
  // Bare, PowerShell passes nothing for the first and `results.docx` for the second.
  ["@smith2020", "'@smith2020'"],
  ["results$final.docx", "'results$final.docx'"],
  ["a,b", "'a,b'"],
  ["#1", "'#1'"],
  ["~/x", "'~/x'"],
  ["the author's", "'the author''s'"],
  // PowerShell takes a typographic apostrophe for a quotation mark too.
  ["the author’s", "'the author’’s'"],
  ["--out=C:\\my papers\\", "'--out=C:\\my papers\\\\'"],
  ["--out=C:\\my papers\\\\", "'--out=C:\\my papers\\\\\\\\'"],
  ['say "hi"', "'say \"hi\"'"],
])("%s is written %s", (part, written) => {
  expect(typed(["set", part])).toBe(`manuscript-guard set ${written}`);
});

test("only a quotation mark inside a value needs the newer PowerShell", () => {
  expect(losesQuotes(["set", 'say "hi"'])).toBe(true);
  expect(losesQuotes(["set", "the author's", "“so”", "my paper.docx"])).toBe(false);
});
