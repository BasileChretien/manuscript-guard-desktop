import "vscode-jsonrpc/browser";
import "./styles/tokens.css";
import "./styles/app.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { Desk } from "./commands/desk.ts";
import { Session } from "./engine/session.ts";
import { i18n } from "./i18n/index.ts";
import { Panel } from "./panel/panel.ts";
import { Providers } from "./settings/providers.ts";
import { tauriChoose, tauriKeys, tauriShell } from "./shell/tauri.ts";

document.documentElement.lang = i18n.language;
document.title = i18n.t("name");

const session = new Session(tauriShell);
const providers = new Providers(session, tauriKeys);
const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root");
createRoot(root).render(
  <StrictMode>
    <App
      session={session}
      desk={new Desk(session)}
      choose={tauriChoose}
      providers={providers}
      panel={new Panel(session, providers)}
    />
  </StrictMode>,
);
