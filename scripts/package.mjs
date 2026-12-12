// Builds the install package in /package/ (D-013): the server bundled into one file with its
// dependencies (server.mjs, run by plain `node`, no node_modules), the built dashboard (dist/),
// package.json with the version, and the start and update files. The release zips this folder;
// the installer and the updater mirror it into the app folder. Run by `npm run build`, after vite.
//
//   node scripts/package.mjs
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { DIST_DIR, INDEX_FILE, PACKAGE_DIR } from './paths.mjs';

/** package.json of the package: only what the server reads (its version) and how Node loads it. */
export function packageManifest(pkg) {
  return { name: pkg.name, productName: 'M365 Governance', version: pkg.version, private: true, type: 'module' };
}

/** cmd.exe needs CRLF; the working tree may hold LF (docs/12). */
export const crlf = (text) => text.replace(/\r?\n/g, '\r\n');

/** Files copied as they are: [from, to in the package]. */
export const FILES = [
  ['tools/update.ps1', 'tools/update.ps1'],
  ['tools/Release.psm1', 'tools/Release.psm1'],
  ['tools/NodeRuntime.psm1', 'tools/NodeRuntime.psm1'],
  ['server/powershell/psHost.ps1', 'tools/psHost.ps1'],
  // The machine check the README names: which PowerShell modules are installed.
  ['tools/check-powershell.ps1', 'tools/check-powershell.ps1'],
  // The shortcut icon, made from public/favicon.svg by `npm run app-icon`.
  ['tools/app/M365 Governance.ico', 'M365 Governance.ico'],
  ['THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_NOTICES.md'],
  ['README.md', 'README.md'],
];
/** Start files, written with CRLF. */
export const CMD_FILES = ['Start M365 Governance.cmd', 'update.cmd'];

// The bundle is ESM; CommonJS packages in it (MSAL) call require() for Node's own modules.
const REQUIRE_BANNER = "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);";

export async function makePackage(root, out = join(root, PACKAGE_DIR)) {
  if (!existsSync(join(root, DIST_DIR, INDEX_FILE))) throw new Error(`${DIST_DIR}/${INDEX_FILE} missing: run vite build first`);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'tools'), { recursive: true });
  await build({
    entryPoints: [join(root, 'server', 'index.ts')],
    outfile: join(out, 'server.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    // The oldest Node the tool runs on (D-018); the installer tries Node 26 for the user.
    target: 'node24',
    banner: { js: REQUIRE_BANNER },
    legalComments: 'external',
    logLevel: 'warning',
  });
  cpSync(join(root, DIST_DIR), join(out, DIST_DIR), { recursive: true });
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  writeFileSync(join(out, 'package.json'), JSON.stringify(packageManifest(pkg), null, 2) + '\n');
  for (const [from, to] of FILES) cpSync(join(root, from), join(out, to));
  for (const name of CMD_FILES) writeFileSync(join(out, name), crlf(readFileSync(join(root, 'tools', 'app', name), 'utf8')));
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  makePackage(root).then(
    (out) => console.log(`package: ${out}`),
    (e) => { console.error(`package: ${e.message}`); process.exit(1); },
  );
}
