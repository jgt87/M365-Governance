// Writes tools/app/M365 Governance.ico, the icon of the Start menu and desktop shortcuts, from
// public/favicon.svg. Run it after a change to the favicon: `npm run app-icon`. It renders each size
// with headless Edge or Chrome on a transparent background and packs the PNGs into one ICO file
// (PNG entries, read by Windows Vista and later).
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const OUT = join(ROOT, "tools", "app", "M365 Governance.ico");
const SIZES = [16, 24, 32, 48, 64, 256];
const BROWSERS = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
];

const browser = BROWSERS.find((p) => existsSync(p));
if (!browser) throw new Error("app-icon: no Edge or Chrome found.");
const svg = readFileSync(join(ROOT, "public", "favicon.svg"), "utf8");

/** The PNG of one size; its width and height are checked. */
function render(dir, size) {
  const page = join(dir, `icon-${size}.html`);
  const png = join(dir, `icon-${size}.png`);
  const sized = svg.replace(/width="32" height="32"/, `width="${size}" height="${size}"`);
  writeFileSync(page, `<!doctype html><html><body style="margin:0;background:transparent">${sized}</body></html>`);
  execFileSync(browser, [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", "--default-background-color=00000000",
    `--user-data-dir=${join(dir, "profile")}`, `--window-size=${size},${size}`, `--screenshot=${png}`, `file:///${page.replace(/\\/g, "/")}`,
  ], { stdio: "ignore", timeout: 60000 });
  // The browser's launcher can exit before the renderer has written the file.
  for (let i = 0; i < 150 && !existsSync(png); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  const data = readFileSync(png);
  const w = data.readUInt32BE(16), h = data.readUInt32BE(20);
  if (w !== size || h !== size) throw new Error(`app-icon: ${size}px came out as ${w}x${h}.`);
  return data;
}

/** One ICO file from PNG images (ICONDIR, one ICONDIRENTRY each, then the images). */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(size >= 256 ? 0 : size, e);
    head.writeUInt8(size >= 256 ? 0 : size, e + 1);
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map((x) => x.data)]);
}

const dir = mkdtempSync(join(tmpdir(), "app-icon-"));
try {
  writeFileSync(OUT, ico(SIZES.map((size) => ({ size, data: render(dir, size) }))));
  console.log(`app-icon: wrote ${OUT} (${SIZES.join(", ")} px)`);
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
