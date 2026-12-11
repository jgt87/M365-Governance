// Build folders shared by the build scripts. The server names the same folder in
// server/config.ts (distDir); it cannot import a script.
export const DIST_DIR = "dist";
/** The install package that `npm run build` writes and the release zips (D-013). */
export const PACKAGE_DIR = "package";
/** The page in DIST_DIR that loads the app. */
export const INDEX_FILE = "index.html";
