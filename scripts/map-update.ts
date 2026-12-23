import { type AppMap, KINDS, type Listed, type Named } from "../src/engine/map.ts";

/** `map` with what it lacks added, each to be shown by the generic screen until a person decides
 * otherwise. What the engine no longer has is left for a person to take out. */
export function updated(map: AppMap, missing: readonly Named[], engine: string): AppMap {
  const lists = KINDS.map((kind) => {
    const added = missing
      .filter((one) => one.kind === kind)
      .map((one): Listed => ({ name: one.name, shows: "generic" }));
    return [kind, [...map[kind], ...added].sort(byName)];
  });
  return { ...(Object.fromEntries(lists) as Omit<AppMap, "engine">), engine };
}

/** The map's file: a name to a line, so that a change to it reads as what changed. */
export function written(map: AppMap): string {
  const lists = KINDS.map((kind) => {
    const lines = map[kind].map((one) => `    ${JSON.stringify(one)}`);
    return `  "${kind}": [${lines.length > 0 ? `\n${lines.join(",\n")}\n  ` : ""}]`;
  });
  return `{\n  "engine": ${JSON.stringify(map.engine)},\n${lists.join(",\n")}\n}\n`;
}

function byName(one: Listed, other: Listed): number {
  return one.name < other.name ? -1 : one.name > other.name ? 1 : 0;
}
