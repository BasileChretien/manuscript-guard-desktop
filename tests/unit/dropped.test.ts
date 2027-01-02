import { expect, test } from "vitest";
import { landing } from "../../src/dropped/landing.ts";

const file = (path: string) => ({ path, folder: false });
const folder = (path: string) => ({ path, folder: true });
const PAPER = file("C:\\papers\\論文.docx");

test.each([
  ["a paper", [PAPER], { to: "audit", paper: PAPER.path, outputs: [] }],
  ["a paper in capitals", [file("C:\\A.PDF")], { to: "audit", paper: "C:\\A.PDF", outputs: [] }],
  ["a folder", [folder("C:\\papers\\one")], { to: "project", folder: "C:\\papers\\one" }],
  ["the file of a project", [file("C:\\one\\paper.yaml")], { to: "project", folder: "C:\\one" }],
  [
    "a paper and its results",
    [folder("C:\\results"), PAPER, file("C:\\t.csv")],
    { to: "audit", paper: PAPER.path, outputs: ["C:\\results", "C:\\t.csv"] },
  ],
  ["two papers", [PAPER, file("C:\\b.pdf")], null],
  ["two folders", [folder("C:\\a"), folder("C:\\b")], null],
  ["a file that is no paper", [file("C:\\t.csv")], null],
  ["nothing with a name", [], null],
  [
    "a paper and a Markdown file",
    [file("C:\\t.md"), PAPER],
    { to: "audit", paper: PAPER.path, outputs: ["C:\\t.md"] },
  ],
  ["a Markdown file", [file("C:\\p.md")], { to: "audit", paper: "C:\\p.md", outputs: [] }],
  ["two Markdown files", [file("C:\\a.md"), file("C:\\b.md")], null],
] as const)("%s, dropped on any page but the audit's", (_, things, where) => {
  expect(landing([...things], null)).toEqual(where);
});

test.each([
  ["a paper", [PAPER], { to: "audit", paper: PAPER.path, outputs: [] }],
  ["a folder", [folder("C:\\r")], { to: "audit", paper: null, outputs: ["C:\\r"] }],
  ["a table", [file("C:\\t.csv")], { to: "audit", paper: null, outputs: ["C:\\t.csv"] }],
  ["the file of a project", [file("C:\\one\\paper.yaml")], { to: "project", folder: "C:\\one" }],
  ["two papers", [PAPER, file("C:\\b.pdf")], null],
  ["nothing with a name", [], null],
] as const)("%s, dropped on the audit's page", (_, things, where) => {
  expect(landing([...things], { named: false, held: false, compares: false })).toEqual(where);
});

test.each([
  ["a paper", [PAPER], { to: "again", paper: PAPER.path }],
  ["a Markdown file", [file("C:\\v2.md")], { to: "again", paper: "C:\\v2.md" }],
  ["the file of a project", [file("C:\\one\\paper.yaml")], { to: "project", folder: "C:\\one" }],
  ["two papers", [PAPER, file("C:\\letter.docx")], null],
  ["a paper and a table", [PAPER, file("C:\\t.csv")], null],
  ["a folder", [folder("C:\\r")], null],
  ["nothing with a name", [], null],
] as const)("%s, dropped where the form is for a revised version", (_, things, where) => {
  expect(landing([...things], { named: true, held: true, compares: true })).toEqual(where);
  expect(landing([...things], { named: false, held: true, compares: true })).toEqual(where);
});

test.each([
  ["a paper", [PAPER], { to: "again", paper: PAPER.path }],
  ["two papers", [PAPER, file("C:\\letter.docx")], null],
  ["a paper and a table", [PAPER, file("C:\\t.csv")], null],
  [
    "a table and a folder",
    [file("C:\\t.csv"), folder("C:\\r")],
    { to: "audit", paper: null, outputs: ["C:\\t.csv", "C:\\r"] },
  ],
] as const)("%s, dropped where one version in the folder is read alone", (_, things, where) => {
  expect(landing([...things], { named: true, held: true, compares: false })).toEqual(where);
});

test.each([
  ["a file of answers", [file("C:\\b\\ada.JSON")], ["C:\\b\\ada.JSON"]],
  ["two of them", [file("C:\\a.json"), file("C:\\b.json")], ["C:\\a.json", "C:\\b.json"]],
  ["a Word file", [PAPER], [PAPER.path]],
  ["a Word file and a file of answers", [PAPER, file("C:\\a.json")], null],
  ["two Word files", [PAPER, file("C:\\b.docx")], null],
  ["another file", [file("C:\\t.csv")], null],
  ["a folder and a file of answers", [folder("C:\\r"), file("C:\\a.json")], null],
  ["a folder of that name with another", [folder("C:\\r.json"), file("C:\\a.json")], null],
  ["nothing with a name", [], null],
] as const)("%s, dropped on the co-authors' page", (_, things, files) => {
  expect(landing([...things], "co-authors")).toEqual(files && { to: "co-authors", files });
});

test("a project dropped on the co-authors' page is opened", () => {
  const opens = (folder: string) => ({ to: "project", folder });
  expect(landing([folder("C:\\two")], "co-authors")).toEqual(opens("C:\\two"));
  expect(landing([file("C:\\two\\paper.yaml")], "co-authors")).toEqual(opens("C:\\two"));
});

test.each([
  // The engine reads numbers from one, and the form has its paper.
  ["a Markdown file", [file("C:\\t.md")], { to: "audit", paper: null, outputs: ["C:\\t.md"] }],
  [
    "two of them",
    [file("C:\\a.md"), file("C:\\b.md")],
    { to: "audit", paper: null, outputs: ["C:\\a.md", "C:\\b.md"] },
  ],
  ["another paper", [PAPER], { to: "audit", paper: PAPER.path, outputs: [] }],
  // The engine reads a paper of this name, and no numbers.
  [
    "another paper in Markdown",
    [file("C:\\p.markdown")],
    { to: "audit", paper: "C:\\p.markdown", outputs: [] },
  ],
] as const)("%s, dropped where the form names a paper already", (_, things, where) => {
  expect(landing([...things], { named: true, held: false, compares: false })).toEqual(where);
});

test.each([
  ["a PDF", [file("C:\\校正.PDF")], { to: "proof", proof: "C:\\校正.PDF" }],
  ["an XML file", [file("C:\\p.nxml")], { to: "proof", proof: "C:\\p.nxml" }],
  ["a web page", [file("C:\\p.html")], { to: "proof", proof: "C:\\p.html" }],
  ["a text", [file("C:\\p.txt")], { to: "proof", proof: "C:\\p.txt" }],
  ["two of them", [file("C:\\a.pdf"), file("C:\\b.pdf")], null],
  ["a proof and a folder", [file("C:\\a.pdf"), folder("C:\\b")], null],
  ["a Word file", [PAPER], null],
  ["a folder", [folder("C:\\papers\\one")], { to: "project", folder: "C:\\papers\\one" }],
  [
    "a folder that is called like a proof",
    [folder("C:\\a.pdf")],
    { to: "project", folder: "C:\\a.pdf" },
  ],
  ["the file of a project", [file("C:\\one\\paper.yaml")], { to: "project", folder: "C:\\one" }],
  ["nothing with a name", [], null],
] as const)("%s, dropped where the line of the proof is", (_, things, where) => {
  expect(landing([...things], "proof")).toEqual(where);
});
