import { type ReactNode, useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "react-aria-components/Button";
import { ProgressBar } from "react-aria-components/ProgressBar";
import { useTranslation } from "react-i18next";
import map from "../engine/app-map.json" with { type: "json" };
import type { AiUses } from "./ai-use/ai-use.ts";
import type { Assistant } from "./assistant/assistant.ts";
import { AuditScreen } from "./audit/AuditScreen.tsx";
import type { Audit } from "./audit/audit.ts";
import type { Builds } from "./build/build.ts";
import { Card } from "./card.tsx";
import type { CoAuthors } from "./co-authors/co-authors.ts";
import type { Desk } from "./commands/desk.ts";
import { Tools } from "./commands/Tools.tsx";
import { DropHere, Unknown, useDrops } from "./dropped/dropping.tsx";
import { type Drops, landing, type Thing } from "./dropped/landing.ts";
import { type Capabilities, type Command, KNOWN_VERSION } from "./engine/capabilities.ts";
import type { Session, SessionState } from "./engine/session.ts";
import type { Panel } from "./panel/panel.ts";
import { ReviewPanel } from "./panel/ReviewPanel.tsx";
import { ProjectScreen } from "./project/ProjectScreen.tsx";
import { type Project, rootOf } from "./project/project.ts";
import { Recently } from "./project/Recently.tsx";
import type { Recent } from "./project/recent.ts";
import type { Rounds } from "./respond/rounds.ts";
import type { Providers } from "./settings/providers.ts";
import { Settings } from "./settings/Settings.tsx";
import type { Choose } from "./shell/choose.ts";
import { Because, Log } from "./stopped.tsx";
import type { Writing } from "./write/writing.ts";

type Page = "start" | "project" | "audit" | "panel" | "tools" | "settings";

interface Given {
  session: Session;
  desk: Desk;
  audit: Audit;
  project: Project;
  builds: Builds;
  aiUses: AiUses;
  coAuthors: CoAuthors;
  writing: Writing;
  assistant: Assistant;
  rounds: Rounds;
  recent: Recent;
  drops: Drops;
  choose: Choose;
  providers: Providers;
  panel: Panel;
}

export function App({
  session,
  desk,
  audit,
  project,
  builds,
  aiUses,
  coAuthors,
  writing,
  assistant,
  rounds,
  recent,
  drops,
  choose,
  providers,
  panel,
}: Given) {
  const { t } = useTranslation();
  const state = useSyncExternalStore(session.subscribe, () => session.state);
  const [page, setPage] = useState<Page>("start");
  // Counted, since a press on the page the person is at leads back to its beginning.
  const [visit, setVisit] = useState(0);
  // What a button on another screen opened. That button is gone, so the focus goes to the title.
  const [from, setFrom] = useState<{ tool: Command | null; isToText?: boolean } | null>(null);
  // Whether the engine was lost since the person came to this page. Ready again, the page comes back
  // with no press of theirs, and has to say so.
  const [lost, setLost] = useState(false);
  const go = (to: Page, by: typeof from = null) => {
    goOn();
    setLost(false);
    setFrom(by);
    setPage(to);
    setVisit(visit + 1);
  };
  useEffect(() => session.start(), [session]);
  useEffect(() => recent.follow(project), [recent, project]);
  useEffect(() => writing.follow(project), [writing, project]);
  useEffect(() => assistant.follow(project), [assistant, project]);
  useEffect(() => rounds.follow(project), [rounds, project]);
  const ready = state.kind === "ready";
  if (!ready && page !== "start" && !lost) {
    setLost(true);
    setFrom(null);
  }
  const commands = ready ? state.capabilities.commands : [];
  const has = (name: string) => commands.some((one) => one.name === name);
  const auditing = commands.find((one) => one.name === "audit");
  const comparing = commands.find((one) => one.name === "compare");
  const pages = PAGES.filter((one) => WITH[one].every(has));
  const at = ready && !pages.includes(page) ? "start" : page;
  /** To where the text of the paper in this folder is written, in its project. */
  const toText = (folder: string) => {
    const root = rootOf(project.state, folder);
    if (root === null) project.open(folder);
    writing.on = root ?? folder;
    go("project", { tool: null, isToText: true });
  };
  const openProject = (folder: string) => {
    project.open(folder);
    go("project", { tool: null });
  };
  const openTheirs = (folder: string) => {
    if (auditing) void audit.open(auditing, folder);
    go("audit", { tool: null });
  };
  /** Opens a folder as what it is: of a paper that somebody else wrote it is no project. */
  const openFolder = async (folder: string, other = openProject) => {
    const theirs = pages.includes("audit") ? await audit.theirs.markedAt(folder) : null;
    if (theirs === null) other(folder);
    else openTheirs(theirs);
  };
  // What is said there changes with no word to this one, so it is asked as it is needed.
  const place = () => {
    if (coAuthors.here) return "co-authors";
    if (at !== "audit" || !auditing) return null;
    const { state, compares } = audit.theirs;
    const held = state.held !== null;
    return { named: audit.isNamed(auditing), held, compares: compares && comparing !== undefined };
  };
  const take = (things: readonly Thing[]): boolean => {
    const where = landing(things, place());
    if (where?.to === "co-authors") {
      coAuthors.here?.take(where.files);
      return true;
    }
    if (where === null || (where.to !== "again" && !pages.includes(where.to))) return false;
    if (where.to === "project") void openFolder(where.folder);
    else if (where.to === "again") audit.theirs.fillAdding({ version: where.paper });
    else if (auditing) {
      const put = () => {
        audit.take(auditing, where);
        if (at !== "audit") go("audit", { tool: null });
      };
      const [one] = things;
      if (things.length === 1 && one?.folder) void openFolder(one.path, put);
      else put();
    }
    return true;
  };
  const { over, unknown, goOn } = useDrops(drops, ready ? take : null);
  return (
    <>
      <header className="bar">
        <p>{t("name")}</p>
      </header>
      <div className="below">
        {ready && <Menu pages={pages} page={at} go={go} />}
        {/* The first screen changes by itself. The others change when the person acts, and say aloud
            only what they mark. */}
        <main aria-live={ready && at !== "start" ? "off" : "polite"}>
          {over && <DropHere place={place()} />}
          {ready && unknown && <Unknown place={place()} />}
          {ready && at === "tools" && (
            <Tools
              capabilities={state.capabilities}
              desk={desk}
              choose={choose}
              write={session.line}
              visit={visit}
              back={lost}
              first={from?.tool ?? null}
            />
          )}
          {ready && at === "audit" && auditing && (
            <AuditScreen
              command={auditing}
              comparing={comparing}
              capabilities={state.capabilities}
              audit={audit}
              choose={choose}
              open={(tool) => go("tools", { tool })}
              focused={lost || from !== null}
            />
          )}
          {ready && at === "panel" && (
            <ReviewPanel
              key={visit}
              panel={panel}
              providers={providers}
              desk={desk}
              project={project}
              toText={toText}
              choose={choose}
            />
          )}
          {ready && at === "project" && (
            <ProjectScreen
              key={visit}
              project={project}
              begin={openFolder}
              recent={recent}
              capabilities={state.capabilities}
              builds={builds}
              aiUses={aiUses}
              coAuthors={coAuthors}
              writing={writing}
              assistant={assistant}
              providers={providers}
              rounds={rounds}
              choose={choose}
              open={(tool, folder, filled) => {
                desk.setFolder(folder);
                if (filled) desk.refill(tool, filled);
                go("tools", { tool });
              }}
              focused={lost || from !== null}
              back={lost || from?.isToText === true}
            />
          )}
          {ready && at === "settings" && <Settings key={visit} providers={providers} />}
          {!(ready && at !== "start") && (
            <Shown
              state={state}
              again={session.start}
              ways={pages.filter(isWay)}
              go={(to) => go(to, { tool: null })}
              recent={
                <>
                  {pages.includes("project") && <Recently recent={recent} open={openProject} />}
                  {pages.includes("audit") && (
                    <Recently recent={audit.theirs.recent} open={openTheirs} whose="theirs" />
                  )}
                </>
              }
            />
          )}
        </main>
      </div>
    </>
  );
}

const PAGES: readonly Page[] = ["start", "project", "audit", "panel", "tools", "settings"];
/** The engine's commands each page is made of. */
const WITH: Record<Page, readonly string[]> = {
  start: [],
  project: ["check", "next"],
  audit: ["audit", "confidential"],
  panel: ["review"],
  tools: [],
  settings: ["review"],
};
/** The pages a person can begin with. */
type Way = "project" | "audit";
const isWay = (page: Page): page is Way => page === "project" || page === "audit";
const WAYS = { project: "project.open_title", audit: "audit.title" } as const;

function Menu({
  pages,
  page,
  go,
}: {
  pages: readonly Page[];
  page: Page;
  go: (page: Page) => void;
}) {
  const { t } = useTranslation();
  return (
    <nav className="menu" aria-label={t("menu.title")}>
      {pages.map((one) => (
        <Button key={one} aria-current={one === page ? "page" : "false"} onPress={() => go(one)}>
          {t(`menu.${one}`)}
        </Button>
      ))}
    </nav>
  );
}

function Shown({
  state,
  again,
  ...begin
}: {
  state: SessionState;
  again: () => void;
} & Begin) {
  switch (state.kind) {
    case "starting":
      return <Starting />;
    case "slow":
      return <Slow log={state.log} again={again} />;
    case "ready":
      return <Ready capabilities={state.capabilities} {...begin} />;
    case "refused":
      return <Refused engine={state.engine} version={state.version} />;
    case "stopped":
      return <Stopped state={state} again={again} />;
  }
}

function Starting() {
  const { t } = useTranslation();
  return (
    <Card title={t("starting.title")}>
      <p>{t("starting.says")}</p>
      <Waiting />
    </Card>
  );
}

function Slow({ log, again }: { log: readonly string[]; again: () => void }) {
  const { t } = useTranslation();
  return (
    <Card title={t("starting.title")}>
      <p>{t("starting.slow")}</p>
      <Waiting />
      <Again again={again} />
      <Log log={log} />
    </Card>
  );
}

function Waiting() {
  const { t } = useTranslation();
  return (
    <ProgressBar className="progress" isIndeterminate aria-label={t("starting.title")}>
      <div className="progress-fill" />
    </ProgressBar>
  );
}

function Again({ again }: { again: () => void }) {
  const { t } = useTranslation();
  return (
    <Button className="main-button" onPress={again}>
      {t("again")}
    </Button>
  );
}

interface Begin {
  /** What a person can begin with. */
  ways: readonly Way[];
  go: (to: Way) => void;
  /** The projects opened last, and the papers somebody else wrote. */
  recent: ReactNode;
}

function Ready({ capabilities, ways, go, recent }: { capabilities: Capabilities } & Begin) {
  const { t } = useTranslation();
  const { engine, commands, gates, features, codes } = capabilities;
  return (
    <Card title={t("ready.title")}>
      <p>{t("ready.engine", { engine })}</p>
      <div className="buttons">
        {ways.map((one) => (
          <Button key={one} className="main-button" onPress={() => go(one)}>
            {t(WAYS[one])}
          </Button>
        ))}
      </div>
      {recent}
      <h2>{t("ready.can")}</h2>
      <ul>
        <li>{t("ready.commands", { count: commands.length })}</li>
        <li>{t("ready.gates", { count: gates.length })}</li>
        <li>{t("ready.features", { count: features.length })}</li>
        <li>{t("ready.codes", { count: codes.length })}</li>
      </ul>
      <p className="note">{t("ready.development")}</p>
    </Card>
  );
}

function Refused({ engine, version }: { engine: string | null; version: number | null }) {
  const { t } = useTranslation();
  return (
    <Card title={t("refused.title")}>
      <p>
        {t("refused.says", {
          made: map.engine,
          found: engine ?? t("refused.nameless"),
          version: version ?? t("refused.numberless"),
          known: KNOWN_VERSION,
        })}
      </p>
      <p>{t("refused.todo")}</p>
    </Card>
  );
}

type StoppedState = Extract<SessionState, { kind: "stopped" }>;

function Stopped({ state, again }: { state: StoppedState; again: () => void }) {
  const { t } = useTranslation();
  const { why, reason, log } = state;
  return (
    <Card title={t(why === "start" ? "stopped.title_start" : "stopped.title_ended")}>
      <p>{t(`stopped.says_${why}`)}</p>
      <Again again={again} />
      <h2>{t("stopped.reason")}</h2>
      <Because reason={reason} />
      <Log log={log} />
    </Card>
  );
}
