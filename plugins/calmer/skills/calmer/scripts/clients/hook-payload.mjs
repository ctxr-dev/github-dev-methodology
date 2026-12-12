import { join } from "node:path";
import { ASSETS_DIR } from "../core/config/context.mjs";
import { loadRows } from "../core/drift/contracts.mjs";
import { DENIAL_REASON, payloadDenial, payloadFinding } from "../core/drift/hook-payload.mjs";
import { applyResults } from "../core/drift/state.mjs";
import { loadDriftState, saveDriftState } from "../core/drift/store.mjs";
import { sharedAtomicOf } from "./probe.mjs";

export const WHERE_AND_WHAT = Object.freeze(["cwd", "tool_input.command"]);

const narrowed = (rows, client) => rows.map((row) => (row.kind === "events" && row.client === client ? { ...row, events: Object.fromEntries(Object.entries(row.events).map(([event, paths]) => [event, paths.filter((path) => WHERE_AND_WHAT.includes(path))])) } : row));

async function recordBroken({ finding, ports }) {
  if (typeof ports.home !== "string") return;
  const loaded = loadDriftState(ports.home);
  if (loaded.status !== "ok" && loaded.status !== "missing") return;
  applyResults(loaded.state, [finding], new Date(ports.now()).toISOString());
  await saveDriftState({ atomic: ports.atomic ?? sharedAtomicOf(), home: ports.home, loaded, state: loaded.state });
}

const emptyWithoutDerivedText = (call, payload) => call.text === "" && typeof payload.command_text !== "string";
const unreadable = (call, payload) => call.cwd === null || (call.kind === "shell" && (call.text === null || emptyWithoutDerivedText(call, payload)));

export async function payloadVerdict({ client, call, payload, ports }) {
  if (ports.switches.guard.active === true) return null;
  const rows = ports.driftRows ?? loadRows(join(ports.assetsDir ?? ASSETS_DIR, "contracts"));
  const finding = payloadFinding(narrowed(rows, client), client, "PreToolUse", payload, { shell: call.kind === "shell" });
  const denial = payloadDenial(finding);
  if (denial === null) return unreadable(call, payload) ? { d: "deny", r: DENIAL_REASON } : null;
  await recordBroken({ finding, ports }).catch(() => undefined);
  return { d: denial.decision, r: denial.reason };
}
