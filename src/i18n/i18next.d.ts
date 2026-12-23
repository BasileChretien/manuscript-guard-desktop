import type app from "../../locales/en/app.json";

// A key that is not in the catalogue is an error of types.
declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "app";
    resources: { app: typeof app };
  }
}
