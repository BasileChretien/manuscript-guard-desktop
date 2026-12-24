import { expect, test } from "vitest";
import { folderOf, nameOf, pathFrom } from "../../src/commands/paths.ts";

test("the quotation marks Windows copies a path with are no part of it", () => {
  expect(pathFrom(' "C:\\papers\\my paper.docx" ')).toBe("C:\\papers\\my paper.docx");
  expect(pathFrom("C:/papers/論文.docx")).toBe("C:/papers/論文.docx");
  // One alone is no pair, and the engine says what it cannot find.
  expect(pathFrom('"C:/papers')).toBe('"C:/papers');
  expect(pathFrom('""')).toBe("");
});

test.each([
  ["C:\\papers\\one\\paper.docx", "C:\\papers\\one"],
  ["c:/papers/one/", "c:/papers"],
  ["C:\\paper.docx", "C:\\"],
  ["D:\\", "D:\\"],
  ["\\\\server\\share\\one\\paper.pdf", "\\\\server\\share\\one"],
  ["\\\\server\\share", "\\\\server\\share"],
  ["/home/one/paper.docx", "/home/one"],
  ["/paper.docx", "/"],
])("%s is in %s", (path, folder) => expect(folderOf(path)).toBe(folder));

test.each(["paper.docx", "one/paper.docx", "C:paper.docx", "", "\\papers\\one"])(
  "%j does not say where it is",
  (path) => expect(folderOf(path)).toBeNull(),
);

test("a paper is called what its file is called without its ending", () => {
  expect(nameOf("C:\\papers\\my paper.v2.docx")).toBe("my paper.v2");
  expect(nameOf("C:/papers/one/")).toBe("one");
  expect(nameOf("C:/papers/.docx")).toBe(".docx");
  // A folder has no ending, and can have a dot.
  expect(nameOf("C:/papers/Smith et al. 2024")).toBe("Smith et al. 2024");
  expect(nameOf("C:/papers/paper.v2")).toBe("paper.v2");
});
