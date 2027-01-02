import { expect, test } from "vitest";
import { CLOSED, type ProjectState } from "../../src/project/project.ts";
import { followed, type Heard, type Since } from "../../src/project/since.ts";

function project(otherwise: Partial<ProjectState> = {}) {
  let state: ProjectState = { ...CLOSED, folder: "C:\\papers\\論文", changes: 4, ...otherwise };
  const told = new Set<() => void>();
  return {
    heard: {
      get state() {
        return state;
      },
      subscribe: (one: () => void) => {
        told.add(one);
        return () => told.delete(one);
      },
    } as Heard,
    becomes: (now: Partial<ProjectState>) => {
      state = { ...state, ...now };
      for (const one of [...told]) one();
    },
    watchers: () => told.size,
  };
}
const follow = (one: ReturnType<typeof project>) => {
  const said: Since[] = [];
  const leave = followed(one.heard, (since) => said.push(since));
  return { said, leave };
};

test("it is the same until the folder says that it changes, and is not followed after that", () => {
  const one = project();
  const { said } = follow(one);
  one.becomes({ doing: "check" });
  expect(said).toEqual(["same"]);
  one.becomes({ changing: true, changes: 5 });
  expect(said).toEqual(["same", "changed"]);
  expect(one.watchers()).toBe(0);
});

test("a change that is told only once it is over is one", () => {
  const one = project();
  const { said } = follow(one);
  one.becomes({ changes: 5 });
  expect(said).toEqual(["same", "changed"]);
});

test("what the app builds is a change for what is of a build, and for nothing else", () => {
  const one = project();
  const said: Since[] = [];
  const { said: others } = follow(one);
  followed(one.heard, (since) => said.push(since), { withBuilds: true });
  one.becomes({ own: 1 });
  expect(said).toEqual(["same", "changed"]);
  expect(others).toEqual(["same"]);
});

test("one that changes as it is begun has changed since", () => {
  expect(follow(project({ changing: true })).said).toEqual(["changed"]);
});

test("where nothing was heard for a while, it is not said to be the same again", () => {
  const one = project();
  const { said } = follow(one);
  one.becomes({ unwatched: "it is on another computer" });
  one.becomes({ unwatched: null });
  expect(said).toEqual(["same", "unsure"]);
  one.becomes({ changes: 6 });
  expect(said).toEqual(["same", "unsure", "changed"]);
});

test("a project that is not watched is unsure from the first", () => {
  expect(follow(project({ unwatched: "no" })).said).toEqual(["unsure"]);
});

test("one that was left is unsure, and what another project says is not heard", () => {
  const one = project();
  const { said } = follow(one);
  one.becomes({ ...CLOSED });
  expect(one.watchers()).toBe(0);
  one.becomes({ folder: "D:\\two", changes: 9 });
  expect(said).toEqual(["same", "unsure"]);
});

test("nobody is told after it was ended", () => {
  const one = project();
  const { said, leave } = follow(one);
  leave();
  one.becomes({ changes: 5 });
  expect(said).toEqual(["same"]);
});
