import assert from "node:assert/strict";
import { join } from "node:path";
import { createFsAtomic, loadSinks } from "../../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { createChains } from "../../../plugins/calmer/skills/calmer/scripts/core/leases/chain.mjs";
import { newRecord } from "../../../plugins/calmer/skills/calmer/scripts/core/leases/record.mjs";
import { seededMasker } from "../../seams/lib/masker.mjs";
import { SKILL_DIR } from "../../seams/lib/tmp.mjs";
import { SESSION_A } from "./env.mjs";

export const WIDGETS = Object.freeze({ host: "github.com", owner: "acme", repo: "widgets" });
const NOW = Date.parse("2026-12-01T06:00:00Z");

export async function holdLease({ home, path, commonDir, identity = WIDGETS, key = "ABC-1", branch = "feat/abc-1", session = SESSION_A, state = "held" }) {
  const masker = seededMasker();
  const atomic = createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker });
  const chains = createChains({ atomic, home, masker });
  const dir = chains.dirOf(identity, key);
  const made = await chains.append(dir, { head: null, record: newRecord({ key, branch, path, commonDir, epoch: 1, state, client: session.client, sessionId: session.id, now: NOW }) });
  assert.equal(made.ok, true);
  return { dir, record: made.record };
}
