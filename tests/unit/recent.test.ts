import { expect, test, vi } from "vitest";
import { MOST, Recent } from "../../src/project/recent.ts";

const settled = () => new Promise((resolve) => setTimeout(resolve));

/** A list whose file holds what the test puts there. */
async function listed(...projects: string[]) {
  const kept = {
    read: vi.fn(async (): Promise<string[]> => projects),
    write: vi.fn(async (_: readonly string[]) => {}),
  };
  const recent = new Recent(kept);
  await settled();
  return { recent, kept };
}

test("what was kept is there at the start, and nothing is written for that", async () => {
  const { recent, kept } = await listed("C:\\one", "C:\\two");
  expect(recent.state).toEqual({ projects: ["C:\\one", "C:\\two"], fault: null });
  expect(kept.write).not.toHaveBeenCalled();
});

test("a project that is opened comes first, once, however its path is written", async () => {
  const { recent, kept } = await listed("C:\\one", "C:\\論文");
  recent.add("c:/論文/");
  await settled();
  expect(recent.state.projects).toEqual(["c:/論文/", "C:\\one"]);
  expect(kept.write).toHaveBeenLastCalledWith(["c:/論文/", "C:\\one"]);
  // The one that is first already is not written again.
  recent.add("C:\\論文");
  await settled();
  expect(kept.write).toHaveBeenCalledTimes(1);
});

test("the list has an end, and one can be taken off it", async () => {
  const all = Array.from({ length: MOST }, (_, number) => `C:\\${number}`);
  const { recent, kept } = await listed(...all);
  recent.add("C:\\new");
  await settled();
  expect(recent.state.projects).toHaveLength(MOST);
  expect(recent.state.projects.at(-1)).toBe(`C:\\${MOST - 2}`);
  recent.forget("C:\\new");
  await settled();
  expect(recent.state.projects[0]).toBe("C:\\0");
  expect(kept.write).toHaveBeenLastCalledWith(recent.state.projects);
});

test("one opened before the list was read is added to it, and nothing kept is lost", async () => {
  const { promise, resolve } = Promise.withResolvers<string[]>();
  const kept = { read: () => promise, write: vi.fn(async (_: readonly string[]) => {}) };
  const recent = new Recent(kept);
  recent.add("C:\\new");
  await settled();
  expect(kept.write).not.toHaveBeenCalled();
  resolve(["C:\\one"]);
  await settled();
  expect(recent.state.projects).toEqual(["C:\\new", "C:\\one"]);
  expect(kept.write).toHaveBeenLastCalledWith(["C:\\new", "C:\\one"]);
});

test("what cannot be read is said and never written over, and what cannot be written is said", async () => {
  const refused = { code: "not-kept", quoted: "access is denied" };
  const { recent, kept } = await listed("C:\\one");
  kept.write.mockRejectedValueOnce(refused);
  recent.add("C:\\two");
  await settled();
  // It is in the list all the same, until the app ends.
  expect(recent.state).toEqual({ projects: ["C:\\two", "C:\\one"], fault: "access is denied" });
  recent.add("C:\\three");
  await settled();
  expect(recent.state.fault).toBeNull();

  const write = vi.fn(async (_: readonly string[]) => {});
  const unread = new Recent({ read: () => Promise.reject(refused), write });
  unread.add("C:\\two");
  await settled();
  expect(unread.state).toEqual({ projects: ["C:\\two"], fault: "access is denied" });
  unread.add("C:\\three");
  await settled();
  expect(write).not.toHaveBeenCalled();
});

test("a project is added once the engine has said that it is one", async () => {
  const { recent } = await listed();
  const watchers = new Set<() => void>();
  const project = {
    state: { next: null } as { next: { kind: string; root: string } | null },
    subscribe: (one: () => void) => {
      watchers.add(one);
      return () => watchers.delete(one);
    },
  };
  const leave = recent.follow(project as never);
  const says = async (kind: string, root = "C:\\papers\\one") => {
    project.state = { next: { kind, root } };
    for (const one of watchers) one();
    await settled();
  };
  for (const kind of ["none", "missing", "authors-only"]) await says(kind);
  expect(recent.state.projects).toEqual([]);
  await says("project");
  expect(recent.state.projects).toEqual(["C:\\papers\\one"]);
  // One that cannot be read now is a project all the same.
  await says("unreadable", "C:\\papers\\two");
  expect(recent.state.projects).toEqual(["C:\\papers\\two", "C:\\papers\\one"]);
  leave();
  await says("project", "C:\\papers\\three");
  expect(recent.state.projects).toHaveLength(2);
});
