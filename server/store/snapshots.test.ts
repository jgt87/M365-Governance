import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { demoSnapshot } from "../../shared/demoSnapshot";
import { SnapshotStore, snapshotId } from "./snapshots";

function tempStore() {
  const dir = realpathSync(mkdtempSync(path.join(os.tmpdir(), "m365gov-")));
  return { dir, store: new SnapshotStore(dir) };
}

describe("SnapshotStore", () => {
  it("saves, lists and reads back a snapshot", async () => {
    const { store } = tempStore();
    const snap = demoSnapshot();
    await store.save(snap);
    const { items, unreadable } = await store.list();
    expect(items.map((i) => i.id)).toEqual([snap.id]);
    expect(unreadable).toEqual([]);
    expect(await store.read(snap.id)).toEqual(snap);
  });

  it("never overwrites an existing snapshot", async () => {
    const { store } = tempStore();
    await store.save(demoSnapshot());
    await expect(store.save(demoSnapshot())).rejects.toThrow(/exists/);
  });

  it("refuses ids that leave the folder", async () => {
    const { store } = tempStore();
    for (const id of ["../x", "..%2Fx", "a/b", ""]) await expect(store.read(id)).rejects.toThrow(/Invalid/);
  });

  it("lists a damaged file as unreadable and keeps it", async () => {
    const { dir, store } = tempStore();
    writeFileSync(path.join(dir, "2026-01-01T000000Z.json"), "{not json");
    const { items, unreadable } = await store.list();
    expect(items).toEqual([]);
    expect(unreadable).toEqual(["2026-01-01T000000Z.json"]);
  });

  it("makes ids from dates", () => {
    expect(snapshotId(new Date("2026-12-10T21:05:09.123Z"))).toBe("2026-12-10T210509Z");
  });
});
