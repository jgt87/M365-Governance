// The kit's guard part alone (kit.js: "One part only: copy kit/core.js, the part's module and the
// modules it imports, then start([part])"): a control with aria-disabled="true" stays focusable and
// no click, key or paste reaches its handlers. The element check found that a press on the disabled
// Scan sites button reached its handler (operator "2b", 2026-12-11).
import { start } from "./styles/kit/kit/core.js";
import { guardPart } from "./styles/kit/kit/guard.js";

start([guardPart]);
