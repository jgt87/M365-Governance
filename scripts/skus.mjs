// Refreshes the product names of the Licenses module (D-015) from Microsoft's list "Product names
// and service plan identifiers for licensing" (MIT License, Copyright (c) Microsoft Corporation;
// THIRD_PARTY_NOTICES.md). No API gives this list, so the repo keeps a copy; the tool never
// downloads it, so a machine that blocks the address still shows names. Run: `npm run skus`.
// Keeps one entry per product: its skuId (GUID), code (String_Id) and display name, plus the date
// of Microsoft's list. Prints what changed against the current copy and writes only on a change.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SOURCE = "https://download.microsoft.com/download/e/3/e/e3e9faf2-f28b-490a-9ada-c6089a1fc5b0/Product%20names%20and%20service%20plan%20identifiers%20for%20licensing.csv";
const OUT = path.join("shared", "modules", "licenses", "skuNames.json");

/** One character inside quotes; returns how many characters it used. */
function quotedChar(s, text, i) {
  if (text[i] !== '"') s.cell += text[i];
  else if (text[i + 1] === '"') { s.cell += '"'; return 2; }
  else s.quoted = false;
  return 1;
}

/** One character outside quotes; returns how many characters it used. */
function plainChar(s, text, i) {
  const c = text[i];
  if (c === '"') s.quoted = true;
  else if (c === ",") { s.row.push(s.cell); s.cell = ""; }
  else if (c === "\n" || c === "\r") {
    s.row.push(s.cell); s.rows.push(s.row); s.row = []; s.cell = "";
    return c === "\r" && text[i + 1] === "\n" ? 2 : 1;
  } else s.cell += c;
  return 1;
}

/** RFC 4180 rows: quoted fields may hold commas, quotes ("") and line breaks. */
export function csvRows(text) {
  const s = { rows: [], row: [], cell: "", quoted: false };
  for (let i = 0; i < text.length; ) i += s.quoted ? quotedChar(s, text, i) : plainChar(s, text, i);
  if (s.cell || s.row.length) s.rows.push([...s.row, s.cell]);
  return s.rows;
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** { skuId: { code, name } }, sorted by skuId; the list has one line per service plan of a product. */
export function skuNames(text) {
  const [head, ...body] = csvRows(text.replace(/^﻿/, ""));
  const col = (name) => {
    const i = head.findIndex((h) => h.trim() === name);
    if (i < 0) throw new Error(`column ${name} missing: the list changed its layout`);
    return i;
  };
  const [name, code, guid] = [col("Product_Display_Name"), col("String_Id"), col("GUID")];
  const out = {};
  for (const r of body) {
    const id = (r[guid] ?? "").trim().toLowerCase();
    if (!GUID.test(id) || out[id]) continue;
    out[id] = { code: (r[code] ?? "").trim(), name: (r[name] ?? "").trim() };
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

/** What a refresh changes: product ids added and removed, and names or codes changed. */
export function skuChanges(before, after) {
  const added = Object.keys(after).filter((id) => !before[id]);
  const removed = Object.keys(before).filter((id) => !after[id]);
  const changed = Object.keys(after).filter((id) => before[id] && (before[id].name !== after[id].name || before[id].code !== after[id].code));
  return { added, removed, changed };
}

/** The current copy, or an empty one when there is none yet. */
function readCopy(file) {
  if (!existsSync(file)) return { updated: null, products: {} };
  const j = JSON.parse(readFileSync(file, "utf8"));
  return { updated: j.updated ?? null, products: j.products ?? {} };
}

function report(c, before, after) {
  const line = (id, s) => `  ${s.code} (${id}): ${s.name}`;
  for (const id of c.added) console.log(`+ ${line(id, after[id])}`);
  for (const id of c.removed) console.log(`- ${line(id, before[id])}`);
  for (const id of c.changed) console.log(`~ ${line(id, after[id])} (was ${before[id].code}: ${before[id].name})`);
  console.log(`skus: ${Object.keys(after).length} products; ${c.added.length} added, ${c.removed.length} removed, ${c.changed.length} changed.`);
}

async function main() {
  const res = await fetch(SOURCE);
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
  const after = skuNames(await res.text());
  const count = Object.keys(after).length;
  if (count < 100) throw new Error(`only ${count} products: the list changed its layout, the copy is kept`);
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const file = path.join(root, OUT);
  const copy = readCopy(file);
  const before = copy.products;
  const c = skuChanges(before, after);
  report(c, before, after);
  const listDate = res.headers.get("last-modified");
  const updated = listDate ? new Date(listDate).toISOString().slice(0, 10) : null;
  if (!c.added.length && !c.removed.length && !c.changed.length && updated === copy.updated) {
    console.log(`skus: the copy is current (list of ${updated}); nothing written.`);
    return;
  }
  writeFileSync(file, JSON.stringify({ source: SOURCE, updated, products: after }, null, 1) + "\n");
  console.log(`skus: written to ${OUT}. Next: run npm test, add a CHANGELOG line, commit the file.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(`skus: ${e.message}`);
    process.exit(1);
  });
}
