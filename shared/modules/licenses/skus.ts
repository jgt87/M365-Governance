// Product display names for the Licenses module, from the copy of Microsoft's product list in
// skuNames.json (refresh: `npm run skus`; THIRD_PARTY_NOTICES.md). A product the copy does not
// know keeps its code, so a new product still shows. Only the collector and the demo import this:
// the name is stored with the item, so the list (88 KB) never reaches the dashboard's bundle.
import list from "./skuNames.json" with { type: "json" };

interface SkuName {
  code: string;
  name: string;
}

const BY_ID = new Map<string, SkuName>(Object.entries(list.products as Record<string, SkuName>));
const BY_CODE = new Map<string, SkuName>();
for (const s of BY_ID.values()) if (!BY_CODE.has(s.code)) BY_CODE.set(s.code, s);

/** "Microsoft 365 E3" for SPE_E3: by skuId first, then by code, else the code itself. */
export function productTitle(code: string, skuId?: string): string {
  return (skuId ? BY_ID.get(skuId.toLowerCase())?.name : undefined) ?? BY_CODE.get(code)?.name ?? code;
}
