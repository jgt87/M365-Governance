// Fictional OneDrives for demo mode and tests, in the same invented tenant as the other modules. Its
// own seeded generator: the other modules' draws do not change. Deterministic per seed. Fixed
// places make every rule fire: owner not found, disabled owner, guest owner, storage nearly full,
// and a deleted OneDrive; the last one has counts the report did not give.
import { DEMO_DOMAIN, DEMO_START, rng } from "../../demoData";
import { DAY_MS } from "../../findings";
import { oneDriveBundle, type Lookup, type OneDriveBundle } from "./model";

const FIRST = ["Noor", "Tom", "Sara", "Milan", "Lotte", "Bram", "Eva", "Jesse", "Fenna", "Ruben", "Iris", "Sem"];
const LAST = ["Visser", "de Wit", "Peeters", "Jansen", "Smit", "Kok"];

/** The OneDrive host of the demo tenant; a reserved .example name. */
const HOST = "https://demo-tenant-my.sharepoint.example/personal";

/** 1 TiB: the default OneDrive allocation. */
const ALLOCATED = 1024 ** 4;

const NOT_FOUND = 3;
const DISABLED = new Set([7, 15]);
const GUEST = 11;
const DELETED = 19;
const NOT_READ = 21;

const at = (now: number, days: number) => new Date(now - days * DAY_MS).toISOString().slice(0, 10);

function demoLookup(i: number): Lookup {
  if (i === NOT_FOUND) return "notFound";
  return i === NOT_READ ? "notRead" : "matched";
}

/** Storage used: every sixth OneDrive is nearly full, the rest use up to 40 %. */
const demoUsed = (i: number, r: () => number) => Math.round(ALLOCATED * (i % 6 === 5 ? 0.92 + r() * 0.07 : r() * 0.4));

function demoOneDrive(i: number, r: () => number, now: number, count: number): OneDriveBundle {
  const first = FIRST[i % FIRST.length]!;
  const last = LAST[Math.floor(i / FIRST.length) % LAST.length]!;
  const local = `${first}.${last}`.toLowerCase().replace(/ /g, "");
  const upn = i === GUEST ? `${local}_partner.example#EXT#@${DEMO_DOMAIN}` : `${local}@${DEMO_DOMAIN}`;
  const url = `${HOST}/${upn.replace(/[@.#]/g, "_").toLowerCase()}`;
  const quiet = i >= count - 4 || r() < 0.1;
  const files = 20 + Math.floor(r() * 4000);
  const lookup = demoLookup(i);
  return oneDriveBundle({
    id: url, url, ownerName: `${first} ${last}`, ownerUpn: upn, deleted: i === DELETED,
    lastActivity: quiet ? at(now, 200 + Math.floor(r() * 400)) : at(now, Math.floor(r() * 60)),
    files, activeFiles: quiet ? 0 : Math.floor(files * r() * 0.3), used: demoUsed(i, r), allocated: ALLOCATED,
    lookup, enabled: lookup === "matched" ? !DISABLED.has(i) : null, guest: lookup === "matched" ? i === GUEST : null,
  });
}

/** Demo OneDrives; the last one has file counts and an allocation the report did not give. */
export function demoOneDrives(seed = 41, now = DEMO_START, count = 24): OneDriveBundle[] {
  const r = rng(seed);
  const out = Array.from({ length: count }, (_, i) => demoOneDrive(i, r, now, count));
  const end = out.at(-1);
  if (end) end.onedrive = { ...end.onedrive, files: null, activeFiles: null, allocated: null };
  return out;
}
