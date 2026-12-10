// Every icon the app draws. scripts/build-icons.mjs writes these into src/styles/kit/kit-icons.js;
// icons.test.ts fails when a component uses a name that is not here.
export const ICON_NAMES = [
  "menu",
  "shield-alert",
  "triangle-alert",
  "circle-minus",
  "eye-off",
  "folder",
  "link",
  "users",
  "tag",
  "download",
  "external-link",
  "log-in",
  "log-out",
  "refresh-cw",
  "x",
  "check",
  "chevron-down",
  "search",
  "info",
  "circle-alert",
  "circle-check",
] as const;
export type IconName = (typeof ICON_NAMES)[number];
