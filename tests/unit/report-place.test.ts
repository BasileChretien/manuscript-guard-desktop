// Where Windows' own window begins when the person says where the start of their report goes. The shell's
// other side is not there, so what it is asked is what is looked at.

import { expect, test, vi } from "vitest";

const save = vi.hoisted(() => vi.fn(async (_: object) => null));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn(), save }));
vi.mock("@tauri-apps/api/core", () => ({ Channel: class {}, invoke: vi.fn(async () => 1) }));

test("it begins in the folder of the paper, as a Word file of the name that is proposed", async () => {
  const { tauriAuditFiles } = await import("../../src/shell/tauri.ts");
  await tauriAuditFiles.place("theirs - from a model", "C:/reviews/Review A");
  expect(save).toHaveBeenCalledExactlyOnceWith({
    defaultPath: "C:\\reviews\\Review A\\theirs - from a model.docx",
    filters: [{ name: "docx", extensions: ["docx"] }],
  });
});
