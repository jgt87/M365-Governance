// Fictional groups and teams for demo mode and tests, in the same invented tenant as the other
// modules. Its own seeded generator: the other modules' draws do not change. Deterministic per seed.
import { DEMO_DOMAIN, DEMO_START, rng } from "../../demoData";
import { DAY_MS } from "../../findings";
import { groupBundle, VISIBILITIES, type GroupBundle, type Visibility } from "./model";

const [PUBLIC, PRIVATE, HIDDEN] = VISIBILITIES;

const NAMES = [
  "Project Delta", "Marketing", "Finance Team", "Board Pack", "Event Team", "Product Launch", "Legal Review", "Sales North",
  "Design Studio", "IT Support", "Research Panel", "HR Policies", "Office Move", "Supplier Portal", "Summer Party", "Quality Board",
  "Customer Care", "Data Team", "Security Office", "Training Hub", "Brand Refresh", "Old Intranet", "Archive 2023", "Ideas Lab",
];
const PEOPLE = ["Noor Visser", "Tom de Wit", "Sara Peeters", "Milan Jansen", "Lotte Smit", "Bram Kok", "Eva Mulder", "Jesse Bos"];
const GUESTS = ["Anouk Bakker", "Ben Dijkstra", "Carla Moreau", "Daan Yilmaz", "Elif Hansen", "Finn Costa"];

const at = (now: number, days: number) => new Date(now - days * DAY_MS).toISOString();
const pick = <T>(list: readonly T[], r: () => number): T => list[Math.floor(r() * list.length)]!;
const take = (list: readonly string[], n: number, start: number) => Array.from({ length: n }, (_, k) => list[(start + k) % list.length]!);

/** Owners for group i: groups 2 and 9 have none, every fifth has one, the rest two or three. */
function demoOwners(i: number, r: () => number): string[] {
  const n = i === 2 || i === 9 ? 0 : i % 5 === 0 ? 1 : 2 + Math.floor(r() * 2);
  return take(PEOPLE, n, Math.floor(r() * PEOPLE.length));
}

/** Guests in group i: about a third of the groups have one to three. */
function demoGuests(r: () => number): string[] {
  return r() < 0.35 ? take(GUESTS, 1 + Math.floor(r() * 3), Math.floor(r() * GUESTS.length)) : [];
}

function demoGroup(i: number, r: () => number, now: number): GroupBundle {
  const name = NAMES[i % NAMES.length]!;
  const owners = demoOwners(i, r);
  const guests = demoGuests(r);
  const age = 30 + Math.floor(r() * 900);
  const quiet = i >= NAMES.length - 3 || r() < 0.1;
  const visibility: Visibility = i % 4 === 1 ? PUBLIC : pick([PRIVATE, PRIVATE, PUBLIC, HIDDEN], r);
  return groupBundle({
    id: `demo-m365group-${i + 1}`, name, mail: `${name.toLowerCase().replace(/[^a-z0-9]+/g, ".")}@${DEMO_DOMAIN}`, visibility,
    team: r() < 0.7, created: at(now, age), owners, ownerCount: owners.length, ownersKnown: true,
    memberCount: owners.length + guests.length + 3 + Math.floor(r() * 60), guests, guestCount: guests.length, membersKnown: true,
    lastActivity: quiet ? at(now, 200 + Math.floor(r() * 400)) : at(now, Math.floor(r() * 60)), activityKnown: true,
  });
}

/** Demo groups; the last one has members and activity that could not be read, to show "Not available". */
export function demoGroups(seed = 31, now = DEMO_START, count = NAMES.length): GroupBundle[] {
  const r = rng(seed);
  const out = Array.from({ length: count }, (_, i) => demoGroup(i, r, now));
  const last = out.at(-1);
  if (last) last.group = { ...last.group, guests: [], guestCount: 0, memberCount: 0, membersKnown: false, lastActivity: null, activityKnown: false, visibility: null };
  return out;
}
