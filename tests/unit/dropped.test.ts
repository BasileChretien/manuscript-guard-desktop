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
] as const)("%s, dropped on any page but the audit's", (_, things, where) => {
  expect(landing([...things], false)).toEqual(where);
});

test.each([
  ["a paper", [PAPER], { to: "audit", paper: PAPER.path, outputs: [] }],
  ["a folder", [folder("C:\\r")], { to: "audit", paper: null, outputs: ["C:\\r"] }],
  ["a table", [file("C:\\t.csv")], { to: "audit", paper: null, outputs: ["C:\\t.csv"] }],
  ["the file of a project", [file("C:\\one\\paper.yaml")], { to: "project", folder: "C:\\one" }],
  ["two papers", [PAPER, file("C:\\b.pdf")], null],
  ["nothing with a name", [], null],
] as const)("%s, dropped on the audit's page", (_, things, where) => {
  expect(landing([...things], true)).toEqual(where);
});
