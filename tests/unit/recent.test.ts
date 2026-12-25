import { expect, test, vi } from "vitest";
import { MOST, Recent } from "../../src/project/recent.ts";

const settled = () => new Promise((resolve) => setTimeout(resolve));

/** The file the list is kept in. */
function file(...projects: string[]) {
  const kept = { projects: projects as readonly string[] };
  return {
    kept,
    read: vi.fn(async () => [...kept.projects]),
    write: vi.fn(async (now: readonly string[]) => {
      kept.projects = now;
    }),
  };
}

async function listed(...projects: string[]) {
  const disk = file(...projects);
  const recent = new Recent(disk);
  await settled();
  return { recent, disk };
}

test("what was kept is there at the start, and nothing is written for that", async () => {
  const { recent, disk } = await listed("C:\\one", "C:\\two");
  expect(recent.state).toEqual({ projects: ["C:\\one", "C:\\two"], fault: null });
  expect(disk.write).not.toHaveBeenCalled();
});

test("a project that is opened comes first, once, however its path is written", async () => {
  const { recent, disk } = await listed("C:\\one", "C:\\論文");
  recent.add("c:/論文/");
  await settled();
  expect(recent.state.projects).toEqual(["c:/論文/", "C:\\one"]);
  expect(disk.kept.projects).toEqual(["c:/論文/", "C:\\one"]);
  // The one that is first already is not written again.
  recent.add("C:\\論文");
  await settled();
  expect(disk.write).toHaveBeenCalledTimes(1);
});

test("the list has an end, and one can be taken off it", async () => {
  const all = Array.from({ length: MOST }, (_, number) => `C:\\${number}`);
  const { recent, disk } = await listed(...all);
  recent.add("C:\\new");
  await settled();
  expect(recent.state.projects).toHaveLength(MOST);
  expect(recent.state.projects.at(-1)).toBe(`C:\\${MOST - 2}`);
  recent.forget("C:\\new");
  await settled();
  expect(recent.state.projects[0]).toBe("C:\\0");
  expect(disk.kept.projects).toEqual(recent.state.projects);
});

test("one opened before the list was read is added to it, and nothing kept is lost", async () => {
  const disk = file("C:\\one");
  const { promise, resolve } = Promise.withResolvers<string[]>();
  disk.read.mockReturnValueOnce(promise);
  const recent = new Recent(disk);
  recent.add("C:\\new");
  await settled();
  expect(recent.state.projects).toEqual(["C:\\new"]);
  expect(disk.write).not.toHaveBeenCalled();
  resolve(["C:\\one"]);
  await settled();
  expect(recent.state.projects).toEqual(["C:\\new", "C:\\one"]);
  expect(disk.kept.projects).toEqual(["C:\\new", "C:\\one"]);
});

test("what cannot be read is said and never written over", async () => {
  const disk = file("C:\\one");
  disk.read.mockRejectedValue({ code: "not-kept", quoted: "access is denied" });
  const recent = new Recent(disk);
  recent.add("C:\\two");
  await settled();
  expect(recent.state).toEqual({ projects: ["C:\\two"], fault: "access is denied" });
  recent.add("C:\\three");
  await settled();
  expect(disk.write).not.toHaveBeenCalled();
});

test("what cannot be written is said, is in the list all the same, and is written with the next", async () => {
  const { recent, disk } = await listed("C:\\one");
  disk.write.mockRejectedValueOnce({ code: "not-kept", quoted: "the disk is full" });
  recent.add("C:\\two");
  await settled();
  expect(recent.state).toEqual({ projects: ["C:\\two", "C:\\one"], fault: "the disk is full" });
  recent.add("C:\\three");
  await settled();
  expect(recent.state).toEqual({ projects: ["C:\\three", "C:\\two", "C:\\one"], fault: null });
  expect(disk.kept.projects).toEqual(recent.state.projects);
});

test("the app started twice keeps what was opened in the other", async () => {
  const disk = file();
  const [one, other] = [new Recent(disk), new Recent(disk)];
  await settled();
  one.add("C:\\one");
  await settled();
  other.add("C:\\two");
  await settled();
  expect(disk.kept.projects).toEqual(["C:\\two", "C:\\one"]);
  expect(other.state.projects).toEqual(["C:\\two", "C:\\one"]);
  // The first still shows its own first, and the disk does not have it there.
  expect(one.state.projects).toEqual(["C:\\one"]);
  one.add("C:\\one");
  await settled();
  expect(disk.kept.projects).toEqual(["C:\\one", "C:\\two"]);
});

test("changes made at once are all kept, in their order", async () => {
  const { recent, disk } = await listed("C:\\one");
  recent.add("C:\\two");
  recent.forget("C:\\one");
  recent.add("C:\\three");
  expect(recent.state.projects).toEqual(["C:\\three", "C:\\two"]);
  await settled();
  expect(recent.state.projects).toEqual(["C:\\three", "C:\\two"]);
  expect(disk.kept.projects).toEqual(["C:\\three", "C:\\two"]);
});

/** A project that says of itself what the test has it say. */
function speaking() {
  const watchers = new Set<() => void>();
  const project = {
    state: { next: null } as { next: { kind: string; root: string } | null },
    subscribe: (one: () => void) => {
      watchers.add(one);
      return () => watchers.delete(one);
    },
  };
  const says = async (kind: string | null, root = "C:\\papers\\one") => {
    project.state = { next: kind === null ? null : { kind, root } };
    for (const one of watchers) one();
    await settled();
  };
  return { project: project as never, says };
}

test("a project is added once the engine has said that it is one", async () => {
  const { recent } = await listed();
  const { project, says } = speaking();
  const leave = recent.follow(project);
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

test("one that is taken off while it is open stays off until it is opened again", async () => {
  const { recent } = await listed();
  const { project, says } = speaking();
  recent.follow(project);
  await says("project");
  recent.forget("C:\\papers\\one");
  // It is looked at again at each change of its files.
  await says("project");
  await says("unreadable");
  await says("project");
  expect(recent.state.projects).toEqual([]);
  await says(null);
  await says("project");
  expect(recent.state.projects).toEqual(["C:\\papers\\one"]);
});
