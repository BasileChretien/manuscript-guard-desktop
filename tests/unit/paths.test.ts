import { expect, test } from "vitest";
import {
  fileUri,
  folderOf,
  inFolder,
  isWithin,
  nameOf,
  pathFrom,
  samePath,
  shown,
} from "../../src/commands/paths.ts";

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
])("%s is in %s", (path, folder) => expect(folderOf(path, true)).toBe(folder));

test.each([
  ["/home/one/paper.docx", "/home/one"],
  ["/paper.docx", "/"],
])("%s is in %s, where there are no drives", (path, folder) =>
  expect(folderOf(path, false)).toBe(folder),
);

test.each(["paper.docx", "one/paper.docx", "C:paper.docx", "", "\\papers\\one", "/papers/one"])(
  "%j does not say where it is",
  (path) => expect(folderOf(path, true)).toBeNull(),
);

test("a paper is called what its file is called without its ending", () => {
  expect(nameOf("C:\\papers\\my paper.v2.docx")).toBe("my paper.v2");
  expect(nameOf("C:/papers/one/")).toBe("one");
  expect(nameOf("C:/papers/.docx")).toBe(".docx");
  // A folder has no ending, and can have a dot.
  expect(nameOf("C:/papers/Smith et al. 2024")).toBe("Smith et al. 2024");
  expect(nameOf("C:/papers/paper.v2")).toBe("paper.v2");
});

test("a path of Windows is shown with its own slashes, and another as it is", () => {
  expect(shown("C:/papers/論文")).toBe("C:\\papers\\論文");
  expect(shown("//server/share/one")).toBe("\\\\server\\share\\one");
  expect(shown("/home/one")).toBe("/home/one");
});

test.each([
  ["C:/papers/One/", "c:\\papers\\one", true],
  ["\\\\server\\share", "//Server/share", true],
  ["C:/papers/one", "C:/papers/one/manuscript", false],
  ["/home/one", "/home/One", false],
  ["/home/One/", "/home/One", true],
  ["/home/One/", "/home/one/", false],
  ["/", "/", true],
])("%s and %s are the same folder: %s", (one, other, same) => {
  expect(samePath(one, other)).toBe(same);
});

test.each([
  ["C:/papers/one", "c:\\papers\\One\\", true],
  ["C:\\papers\\one\\manuscript\\parts", "C:/papers/one", true],
  ["C:/papers/one", "C:/papers/one/manuscript", false],
  // A name that begins as the other does is another folder.
  ["C:/papers/one-more", "C:/papers/one", false],
  ["C:/papers", "C:\\", true],
  ["D:/papers", "C:\\", false],
  ["\\\\server\\share\\one", "//server/share", true],
  ["papers/one", "C:/papers", false],
])("%s is %s or in it: %s", (one, other, isIn) => {
  expect(isWithin(one, other)).toBe(isIn);
});

test("a file is named from its folder, and has the address other programs know it by", () => {
  expect(inFolder("C:/papers/one/", "manuscript/main.md")).toBe(
    "C:\\papers\\one\\manuscript\\main.md",
  );
  expect(fileUri("C:\\my papers\\論文 #1\\100%.md")).toBe(
    "file:///C:/my%20papers/%E8%AB%96%E6%96%87%20%231/100%25.md",
  );
  expect(fileUri("\\\\server\\share\\one.md")).toBe("file://server/share/one.md");
  expect(fileUri("/home/one two.md")).toBe("file:///home/one%20two.md");
  // Windows lets a name have half of a character, which no address can.
  expect(fileUri("C:\\\ud83d.md")).toBe("file:///C:/%EF%BF%BD.md");
});
