import { expect, test } from "vitest";
import { byStage, matching } from "../../src/commands/stages.ts";
import type { Capabilities } from "../../src/engine/capabilities.ts";
import { DOCUMENT } from "../support/shell.ts";

const command = (name: string, help = "") => ({ ...DOCUMENT.commands[0], name, help });
const capabilities = {
  ...DOCUMENT,
  commands: [command("check", "run every gate"), command("build"), command("odd")],
  work_stages: [
    { id: "write", title: "Write", says: "Write the paper." },
    { id: "check", title: "Check", says: "Check it." },
    { id: "submit", title: "Submit", says: "Send it." },
  ],
  features: [
    { id: "a", stage: "check", commands: ["check"] },
    { id: "b", stage: "write", commands: ["build", "check"] },
    { id: "c", stage: "check", commands: ["check"] },
  ],
} as unknown as Capabilities;

const names = (stages: ReturnType<typeof byStage>) =>
  stages.map(({ stage, commands }) => [stage?.id ?? null, commands.map((one) => one.name)]);

test("a command is under each stage of a feature that names it, once, in the engine's order", () => {
  expect(names(byStage(capabilities))).toEqual([
    ["write", ["check", "build"]],
    ["check", ["check"]],
    // No feature names it, and it is listed all the same.
    [null, ["odd"]],
  ]);
});

test("the words a person looks for are found in a name or its help, in any case", () => {
  const commands = capabilities.commands;
  expect(matching(commands, "GATE").map((one) => one.name)).toEqual(["check"]);
  expect(matching(commands, "buil").map((one) => one.name)).toEqual(["build"]);
  expect(matching(commands, "  ")).toEqual(commands);
  expect(matching(commands, "gate every").map((one) => one.name)).toEqual(["check"]);
  expect(matching(commands, "nothing like it")).toEqual([]);
});
