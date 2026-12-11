// npm run probe:sites [-- --port 5230]: asks the running, signed-in server to test the other list
// sources (POST /api/probe) and prints the status and the count of each. No names or addresses:
// the output can be pasted into a message. GET only toward the tenant (server/probe.ts).
const at = process.argv.indexOf("--port");
const port = at > 0 ? Number(process.argv[at + 1]) : 5230;
const base = `http://127.0.0.1:${port}`;

let res;
try {
  res = await fetch(`${base}/api/probe`, { method: "POST", headers: { "X-M365Gov": "1", Origin: base } });
} catch {
  console.error(`[probe] No server on ${base}. Start the tool, sign in, then run this again.`);
  process.exit(1);
}
const body = await res.json().catch(() => ({}));
if (!res.ok) {
  console.error(`[probe] ${res.status}: ${body.error ?? "The probe failed."}`);
  process.exit(1);
}
for (const r of body.results) {
  const what = r.count === null ? `failed: ${r.error}` : `${r.count} on the first page${r.more ? ", more pages" : ""}`;
  console.log(`${r.module} | ${r.name} | ${r.status ?? "no answer"} | ${what}`);
}
if (body.results.length === 0) console.log("No module that is on has another list source to test.");
