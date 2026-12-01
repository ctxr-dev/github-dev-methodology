import { join } from "node:path";
import { createFsAtomic, loadSinks } from "../../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { createChains } from "../../../plugins/calmer/skills/calmer/scripts/core/leases/chain.mjs";
import { newRecord } from "../../../plugins/calmer/skills/calmer/scripts/core/leases/record.mjs";
import { SKILL_DIR } from "../../seams/lib/tmp.mjs";
import { seededMasker } from "../../seams/lib/masker.mjs";

const [home, key, session, startAt] = process.argv.slice(2);
const identity = { host: "github.com", owner: "acme", repo: "widgets" };
const masker = seededMasker();
const atomic = createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker });
const chains = createChains({ atomic, home, masker });
const dir = chains.dirOf(identity, key);
const record = newRecord({ key, branch: "b", path: "/tmp/p", commonDir: "/tmp/c/.git", epoch: 1, state: "held", client: "claude", sessionId: session, now: Date.now() });
while (Date.now() < Number(startAt)) continue;
const result = await chains.append(dir, { head: null, record });
process.stdout.write(`${JSON.stringify({ session, ok: result.ok })}\n`);
