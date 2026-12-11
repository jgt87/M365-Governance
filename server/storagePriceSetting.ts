// The storage price setting (Settings, Storage) for the server: the price in memory, and a write
// to the settings file on each change when `write` is given (demo mode keeps it in memory only).
// A local setting: nothing is read from or written to the tenant.
import type { StoragePrice } from "../shared/storagePrice";
import type { AppDeps } from "./app";

export function storagePriceDeps(initial: StoragePrice | null, write?: (price: StoragePrice | null) => Promise<void>): Pick<AppDeps, "storagePrice" | "setStoragePrice"> {
  let price = initial;
  return {
    storagePrice: () => price,
    setStoragePrice: async (next) => {
      await write?.(next);
      price = next;
      return price;
    },
  };
}
