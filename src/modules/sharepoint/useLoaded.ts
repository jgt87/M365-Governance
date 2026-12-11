// One read for a view's summary: loading, ready or error, read again when `key` changes. A late
// answer for an older key is dropped, so it never replaces what the page shows now.
import { useEffect, useState } from "react";

export type Loaded<T> = { state: "loading" } | { state: "ready"; value: T } | { state: "error"; message: string };

export function useLoaded<T>(key: string, load: () => Promise<T>): Loaded<T> {
  const [s, setS] = useState<Loaded<T>>({ state: "loading" });
  useEffect(() => {
    let current = true;
    setS({ state: "loading" });
    load().then(
      (value) => current && setS({ state: "ready", value }),
      (e: unknown) => current && setS({ state: "error", message: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      current = false;
    };
    // design: `load` is a new function each render; `key` names what it reads.
  }, [key]);
  return s;
}
