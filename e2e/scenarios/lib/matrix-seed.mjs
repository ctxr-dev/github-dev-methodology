import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadSeams } from "./seams.mjs";

const [scripts, home, account] = process.argv.slice(2);
const MARKET = "/src/market";
const { load, masker } = await loadSeams(scripts);
const { writeSwitch } = await load("core/switch.mjs");
const { createFsAtomic, loadSinks } = await load("core/fs-atomic.mjs");
const { loadDriftState, saveDriftState } = await load("core/drift/store.mjs");
const { emptyState } = await load("core/drift/state.mjs");
const atomic = createFsAtomic({ sinks: loadSinks(join(scripts, "..", "assets", "sinks")), masker });
await writeSwitch({ home, kind: "secrets", action: "off", duration: "1h", atomic, ancestor: null, isTerminal: true });
const saved = await saveDriftState({ atomic, home, loaded: loadDriftState(home), state: emptyState() });
mkdirSync(join(account, ".omp"), { recursive: true });
const catalog = { sourceType: "local", sourceUri: MARKET, catalogPath: `${MARKET}/.claude-plugin/marketplace.json` };
writeFileSync(join(account, ".omp", "marketplaces.json"), `${JSON.stringify({ marketplaces: [catalog] })}\n`);
process.stdout.write(`${JSON.stringify(saved)}\n`);
