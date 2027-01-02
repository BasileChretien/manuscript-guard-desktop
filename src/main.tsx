import "vscode-jsonrpc/browser";
import "./styles/tokens.css";
import "./styles/app.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { AiUses } from "./ai-use/ai-use.ts";
import { Assistant } from "./assistant/assistant.ts";
import { Audit } from "./audit/audit.ts";
import { TheirFolder } from "./audit/their-folder.ts";
import { Builds } from "./build/build.ts";
import { CoAuthors } from "./co-authors/co-authors.ts";
import { Desk } from "./commands/desk.ts";
import { LiveChecks } from "./engine/live.ts";
import { Session } from "./engine/session.ts";
import { i18n } from "./i18n/index.ts";
import { Panel } from "./panel/panel.ts";
import { joinsNext } from "./project/next.ts";
import { Project, rootOf } from "./project/project.ts";
import { Recent } from "./project/recent.ts";
import { Turns } from "./project/turns.ts";
import { Rounds } from "./respond/rounds.ts";
import { Providers } from "./settings/providers.ts";
import {
  tauriAnswers,
  tauriAside,
  tauriAuditFiles,
  tauriChoose,
  tauriClosing,
  tauriCopies,
  tauriDocuments,
  tauriDrops,
  tauriKeys,
  tauriLetters,
  tauriLive,
  tauriPanelAnswers,
  tauriPanelReadings,
  tauriRecent,
  tauriShell,
  tauriTheirRecent,
  tauriTheirs,
  tauriWatcher,
} from "./shell/tauri.ts";
import { Editor, type Given } from "./write/editor.ts";
import { Writing } from "./write/writing.ts";

document.documentElement.lang = i18n.language;
document.title = i18n.t("name");

const session = new Session(tauriShell);
// What the person runs goes before what the app runs by itself.
const turns = new Turns(session);
const providers = new Providers(turns, tauriKeys);
// The audit has a desk of its own: what is filled in there is not what a tool is given.
const theirs = new TheirFolder(turns, tauriTheirs, new Recent(tauriTheirRecent));
const audit = new Audit(new Desk(turns), tauriAuditFiles, theirs);
const joins = () => session.state.kind === "ready" && joinsNext(session.state.capabilities);
const project = new Project(turns, tauriWatcher, joins);
const builds = new Builds(new Desk(turns), tauriDocuments, project);
const recent = new Recent(tauriRecent);
const live = new LiveChecks(tauriLive);
const edit = (given: Given) => new Editor(given);
const writing = new Writing(session, tauriCopies, tauriAside, live, edit);
const rounds = new Rounds(turns, {
  text: session.text,
  store: tauriLetters,
  answers: tauriAnswers,
});
const panel = new Panel(turns, providers, {
  answers: tauriPanelAnswers,
  reading: { text: session.text, edit, store: tauriPanelReadings },
  // The text of the project that is open is the one on the screen, whichever of its folders is named.
  wordings: {
    engine: session,
    papers: (folder) => writing.of(rootOf(project.state, folder) ?? folder),
  },
});
tauriClosing(async () => {
  await Promise.all([
    writing.keepNow(),
    rounds.letter.keepNow(),
    rounds.drafts.keepNow(),
    panel.answers.keepNow(),
    panel.readings.keepNow(),
  ]);
});
const assistant = new Assistant(session, turns, providers);
const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root");
createRoot(root).render(
  <StrictMode>
    <App
      session={session}
      desk={new Desk(turns)}
      audit={audit}
      project={project}
      builds={builds}
      aiUses={new AiUses(turns)}
      coAuthors={new CoAuthors(turns, panel)}
      writing={writing}
      assistant={assistant}
      rounds={rounds}
      recent={recent}
      drops={tauriDrops}
      choose={tauriChoose}
      providers={providers}
      panel={panel}
    />
  </StrictMode>,
);
