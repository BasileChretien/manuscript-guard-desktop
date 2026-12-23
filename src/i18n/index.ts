// The catalogue: every string the app says. What the engine says is not in it, and is marked where
// it is shown (EngineText).

import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import app from "../../locales/en/app.json" with { type: "json" };

export const catalogue = app;

i18n.use(initReactI18next).init({
  lng: "en",
  fallbackLng: "en",
  ns: ["app"],
  defaultNS: "app",
  resources: { en: { app } },
  initAsync: false,
  // React writes text as text, so nothing needs escaping here.
  interpolation: { escapeValue: false },
});

export { i18n };
