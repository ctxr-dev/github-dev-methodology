import { TIMING } from "../../../plugins/calmer/skills/calmer/scripts/core/request/timing.mjs";

export const STORM_TIMING = Object.freeze({ ...TIMING, spacingMs: 2, sustainedMs: 10, leadSustainedSteps: 60_000 });
