// Settings, Modules: which switch may change, and what a change says. Pure, so it is tested alone.
import type { ModuleId } from "../../shared/model";

export const LAST_MODULE = "At least one module stays on.";
export const RUN_BUSY = "Wait until the collection run ends.";

/** Why a module's switch cannot change now, or null when it can. */
export function switchBlocked(id: ModuleId, on: readonly ModuleId[], running: boolean): string | null {
  if (running) return RUN_BUSY;
  return isLast(id, on) ? LAST_MODULE : null;
}

/**
 * True when `id` is the only module that is on. design: its switch keeps the accent of every other
 * switch that is on, not the faded look of a disabled one (operator, 2026-12-11); a flip says why not.
 */
export const isLast = (id: ModuleId, on: readonly ModuleId[]): boolean => on.length === 1 && on[0] === id;

/** The modules that are on after the switch of `id` is flipped. */
export const flipped = (id: ModuleId, on: readonly ModuleId[]): ModuleId[] => (on.includes(id) ? on.filter((m) => m !== id) : [...on, id]);

/** What a saved change says: where it is kept, and, for a module turned on, to sign in again. */
export function savedText(turnedOn: boolean, demo: boolean): string {
  if (demo) return "Demo mode: the change lasts until the server stops.";
  return turnedOn
    ? "Saved in the settings file on this computer. Sign in again to give the module's read permissions, then run a collection."
    : "Saved in the settings file on this computer. The next run does not read this module.";
}
