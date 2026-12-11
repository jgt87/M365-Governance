// Fictional guests for demo mode and tests, in the same invented tenant as the other modules. Its
// own seeded generator: the other modules' draws do not change. Deterministic per seed.
import { DEMO_DOMAIN, DEMO_START, rng } from "../../demoData";
import { DAY_MS } from "../../findings";
import { guestBundle, type GuestBundle, type GuestGroup, type InviteState } from "./model";

const FIRST = ["Anouk", "Ben", "Carla", "Daan", "Elif", "Finn", "Gaia", "Hamza", "Ines", "Joris", "Katja", "Luuk"];
const LAST = ["Bakker", "Dijkstra", "Moreau", "Yilmaz", "Hansen", "Costa", "Weber", "Ito"];
const PARTNERS = ["partner.example", "supplier.example", "agency.example", "consult.example"];

/** Invented groups of the demo tenant. */
const GROUPS: GuestGroup[] = [
  "Project Delta", "Marketing Agency", "Supplier Portal", "Finance Review", "Board Pack", "Event Team", "Product Launch",
  "Legal Review", "Sales EMEA", "Design Studio", "IT Vendors", "Research Panel",
].map((name, i) => ({ id: `demo-group-${i + 1}`, name }));

const at = (now: number, days: number) => new Date(now - days * DAY_MS).toISOString();

/** Groups for guest i: most have one to three, guest 5 is in nearly all of them. */
function demoGroups(i: number, r: () => number): GuestGroup[] {
  const n = i === 5 ? GROUPS.length - 1 : 1 + Math.floor(r() * 3);
  const start = Math.floor(r() * GROUPS.length);
  return Array.from({ length: n }, (_, k) => GROUPS[(start + k) % GROUPS.length]!);
}

function demoGuest(i: number, r: () => number, now: number): GuestBundle {
  const first = FIRST[i % FIRST.length]!;
  const last = LAST[Math.floor(i / FIRST.length) % LAST.length]!;
  const local = `${first.toLowerCase()}.${last.toLowerCase()}`;
  const domain = PARTNERS[Math.floor(r() * PARTNERS.length)]!;
  const age = 10 + Math.floor(r() * 600);
  const invite: InviteState | null = r() < 0.15 ? "PendingAcceptance" : r() < 0.1 ? null : "Accepted";
  const quiet = r() < 0.3;
  const seen = quiet ? (r() < 0.4 ? null : at(now, 100 + Math.floor(r() * 300))) : at(now, Math.floor(r() * 60));
  return guestBundle({
    id: `demo-guest-${i}`, name: `${first} ${last}`, mail: `${local}@${domain}`, upn: `${local}_${domain}#EXT#@${DEMO_DOMAIN}`,
    enabled: r() > 0.05, created: at(now, age), invite, inviteChanged: invite ? at(now, Math.max(0, age - 1)) : null,
    lastSignIn: invite === "PendingAcceptance" ? null : seen, signInKnown: true, groups: demoGroups(i, r), groupsKnown: true,
  });
}

/** Demo guests; the last one has memberships that could not be read, to show "Not available". */
export function demoGuests(seed = 23, now = DEMO_START, count = 30): GuestBundle[] {
  const r = rng(seed);
  const out = Array.from({ length: count }, (_, i) => demoGuest(i, r, now));
  const last = out.at(-1);
  if (last) last.guest = { ...last.guest, groups: [], groupsKnown: false };
  return out;
}
