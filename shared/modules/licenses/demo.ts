// A fictional license picture for demo mode and tests, in the same invented tenant as the other
// modules. Deterministic: the same seed gives the same products and users.
import { DEMO_DOMAIN, DEMO_START, rng } from "../../demoData";
import { DAY_MS } from "../../findings";
import { productBundle, userBundle, type LicenseBundle, type LicenseUser, type MailboxState, type Product, type ProductState } from "./model";
import { productTitle } from "./skus";
import { PS_SEED } from "../tenant/demo";

const FIRST = ["Ada", "Bram", "Chloe", "Dev", "Eline", "Farid", "Greta", "Hugo", "Iris", "Jonas", "Kim", "Lotte", "Mehmet", "Noor", "Olaf", "Petra"];
const LAST = ["Verhoef", "Oosting", "Marsh", "Patel", "Kort", "Nassar", "Lind", "Brandt", "Vos", "Ruiz", "Smit", "Okafor"];

/** Product codes as Graph names them; counts are invented. */
const PRODUCTS: { name: string; bought: number; status: ProductState }[] = [
  { name: "SPE_E3", bought: 40, status: "Enabled" },
  { name: "SPE_E5", bought: 12, status: "Enabled" },
  { name: "POWER_BI_PRO", bought: 15, status: "Enabled" },
  { name: "VISIOCLIENT", bought: 5, status: "Warning" },
  { name: "PROJECTPROFESSIONAL", bought: 3, status: "Suspended" },
];


function demoUser(i: number, r: () => number, now: number): LicenseUser & { productIndex: number } {
  const first = FIRST[i % FIRST.length]!;
  const last = LAST[Math.floor(i / FIRST.length) % LAST.length]!;
  const guest = r() < 0.06;
  const daysAgo = r() < 0.15 ? 120 + Math.floor(r() * 200) : Math.floor(r() * 20);
  const seen = new Date(now - daysAgo * DAY_MS).toISOString();
  const productIndex = r() < 0.7 ? 0 : Math.floor(r() * PRODUCTS.length);
  const upn = guest ? `${first.toLowerCase()}.${last.toLowerCase()}_partner.example#EXT#@${DEMO_DOMAIN}` : `${first.toLowerCase()}.${last.toLowerCase()}@${DEMO_DOMAIN}`;
  return {
    id: `demo-user-${i}`, name: `${first} ${last}`, upn, enabled: r() > 0.05, guest, products: [productTitle(PRODUCTS[productIndex]!.name)],
    lastActivity: seen.slice(0, 10), activityKnown: true, lastSignIn: seen, signInKnown: true, productIndex,
    // From the index, not from r(): the draw order stays as it was (D-024).
    leaveDate: demoLeave(i, now), leaveKnown: true, synced: i % 3 !== 0,
  };
}

/** A few invented end dates: some past, some within 30 days, some later; most users have none. */
function demoLeave(i: number, now: number): string | null {
  const days = ({ 4: -12, 9: 18, 17: -40, 23: 75, 31: 6 } as Record<number, number>)[i];
  return days === undefined ? null : new Date(now + days * DAY_MS).toISOString();
}

/** Products and licensed users; each user holds one product, counted into the product's assigned. */
export function demoLicenses(seed = 11, now = DEMO_START, users = 60): LicenseBundle[] {
  const r = rng(seed);
  const list = Array.from({ length: users }, (_, i) => demoUser(i, r, now));
  const assigned = PRODUCTS.map((_, p) => list.filter((u) => u.productIndex === p).length);
  const products: Product[] = PRODUCTS.map((p, i) => ({
    id: `demo-sku-${i + 1}`, name: p.name, title: productTitle(p.name), status: p.status, enabled: p.status === "Enabled" ? Math.max(p.bought, assigned[i]!) : 0,
    warning: p.status === "Warning" ? Math.max(p.bought, assigned[i]!) : 0, suspended: p.status === "Suspended" ? p.bought : 0,
    assigned: assigned[i]!, appliesTo: "User",
  }));
  const mailbox = demoMailboxes(users, seed);
  return [...products.map(productBundle), ...list.map(({ productIndex: _p, ...u }, i) => userBundle({ ...u, sharedMailbox: mailbox[i]! }))];
}

/** Which demo users are shared mailboxes, as if Exchange Online PowerShell were connected (D-026). */
function demoMailboxes(users: number, seed: number): MailboxState[] {
  const r = rng(seed + PS_SEED);
  return Array.from({ length: users }, () => (r() < 0.08 ? "yes" : "no"));
}
