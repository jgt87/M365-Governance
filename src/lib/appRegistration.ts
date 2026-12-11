// Wording and checks for Settings, App registration (D-023). Pure; tested in appRegistration.test.ts.
import type { AppState } from "./api";

/** The name of Microsoft's public app, as the sign-in page shows it. */
export const PUBLIC_APP_NAME = "Microsoft Graph Command Line Tools";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Null when the text is a client ID, else what is wrong, with an invented example. */
export function clientIdError(text: string): string | null {
  const t = text.trim();
  if (!t) return "Enter the application (client) ID.";
  return ID.test(t) ? null : "An ID has the form 1a2b3c4d-0000-4000-8000-123456789abc: 32 letters and digits in 5 groups.";
}

/** What the sign-in uses now, in one sentence. */
export function modeText(app: AppState): string {
  return app.mode === "own"
    ? "The tool signs in with your own app registration."
    : `The tool signs in with Microsoft's public app, ${PUBLIC_APP_NAME}. No setup is needed.`;
}

/** What the public app cannot read; shown only while the public app is in use. */
export const PUBLIC_APP_LIMIT =
  "With the public app, the parts that read SharePoint directly may show as not readable: file labels, files that cannot take a label, broad access and sharing link groups. Connect your own app registration to read them.";

const NOT_IN_DEMO = "Not in demo mode.";
const RUN_ACTIVE = "The app can change after the collection run.";

/** Why the app cannot be changed now, or null when it can. */
export const changeBlocked = (demo: boolean, running: boolean): string | null => (demo ? NOT_IN_DEMO : running ? RUN_ACTIVE : null);

/** Why the list button is off, or null when it can be used. */
export function findBlocked(demo: boolean, user: string | null, running: boolean): string | null {
  if (!demo && !user) return "Sign in, then find the app registrations.";
  return changeBlocked(demo, running);
}
