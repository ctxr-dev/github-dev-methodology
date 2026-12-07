import { fail, line, ok, warn } from "../doctor/lines.mjs";
import { reconcile } from "../merge/governance-baseline.mjs";
import { fingerprintFile } from "../merge/governance-record.mjs";
import { currentNodeId, oldLayersWithNodeId, renamesOf } from "../merge/governance-rename.mjs";
import { noReaderText, renamedText, unreadableText, unstoredText } from "../merge/governance-text.mjs";
import { layered } from "../registry/resolve.mjs";
import { rowsOf } from "../registry/rows.mjs";

const AUTHORITY_KEYS = ["permissions.merge", "permissions.auto_merge"];
const FINGERPRINT = "change-host.fingerprint";
const GOVERNANCE = "change-host.governance";
const RENAMED = "change-host.renamed";

const switchWord = (on) => (on ? "on" : "off");
const present = (...values) => values.every((value) => value !== undefined && value !== null);

function methodsLine(facts) {
  const methods = facts.mergeMethods.length === 0 ? "none" : facts.mergeMethods.join(", ");
  const text = `merge methods on: ${methods}; auto-merge ${switchWord(facts.autoMerge)}; delete branch on merge ${switchWord(facts.deleteBranchOnMerge)}`;
  return facts.mergeMethods.length === 0 ? warn("change-host.merge-methods", text) : ok("change-host.merge-methods", text);
}

function scopedKeysOf(ports) {
  try {
    const rows = rowsOf(ports.registry);
    return AUTHORITY_KEYS.filter((key) => layered(ports.layersRead.layers, rows.get(key)).value === "scoped");
  } catch {
    return [];
  }
}

function requiredLine(facts, scopedKeys) {
  const approvals = facts.requiredApprovals === 0 ? "no approval" : `${facts.requiredApprovals} ${facts.requiredApprovals === 1 ? "approval" : "approvals"}`;
  const checks = facts.requiredChecks.length === 0 ? "no check" : `the ${facts.requiredChecks.length === 1 ? "check" : "checks"} ${facts.requiredChecks.join(", ")}`;
  const text = `${facts.branch} needs ${approvals} and ${checks}`;
  if (facts.requiredChecks.length > 0 || scopedKeys.length === 0) return ok("change-host.required", text);
  return fail("change-host.required", `${text}, but ${scopedKeys.join(" and ")} ${scopedKeys.length === 1 ? "is" : "are"} scoped. With no required check on ${facts.branch}, nothing on GitHub stops a failing change from merging. Add a required check to ${facts.branch}, or set ${scopedKeys.join(" and ")} to ask`);
}

function bypassLine(facts) {
  if (facts.bypass.length === 0) return ok("change-host.bypass", `no ruleset applies to ${facts.branch}, so there is nothing to bypass`);
  const open = facts.bypass.filter((value) => value !== "never");
  if (open.length === 0) return ok("change-host.bypass", `your account cannot bypass the rules of ${facts.branch}`);
  return warn("change-host.bypass", `your account can bypass the rules of ${facts.branch} (${open.join(", ")}); Calmer never uses a bypass`);
}

const queueLine = (facts) => ok("change-host.queue", `merge queue: ${facts.queue}`);
const renamedLines = (renames) => renames.map((rename) => warn(RENAMED, renamedText(rename)));

function recordPathOf({ home, identity, atomic }) {
  if (!present(home, identity, atomic)) return null;
  try {
    return fingerprintFile(home, identity);
  } catch {
    return null;
  }
}

async function fingerprintLines(facts, ports) {
  const path = recordPathOf(ports);
  if (path === null) return [ok(FINGERPRINT, unstoredText(facts.fingerprint))];
  const layers = typeof facts.nodeId === "string" ? oldLayersWithNodeId(ports) : [];
  const renames = renamesOf({ layers, nodeId: facts.nodeId, identity: ports.identity });
  if (renames.length > 0) return renamedLines(renames);
  const readAt = new Date(ports.now ?? Date.now()).toISOString();
  const verdict = await reconcile({ facts, atomic: ports.atomic, path, readAt, acceptRules: ports.acceptRules === true });
  return [line(FINGERPRINT, verdict.level, verdict.message)];
}

async function readFacts(ports) {
  const facts = await ports.governance.read();
  return { facts, lines: [methodsLine(facts), requiredLine(facts, scopedKeysOf(ports)), bypassLine(facts), queueLine(facts)] };
}

export async function governanceChecks(ports) {
  if (typeof ports.governance?.read !== "function") return [];
  let read;
  try {
    read = await readFacts(ports);
  } catch (error) {
    return [fail(GOVERNANCE, unreadableText(error, ports.acceptRules === true))];
  }
  return [...read.lines, ...(await fingerprintLines(read.facts, ports))];
}

async function renameChecks(ports) {
  if (ports.acceptRules === true) return [fail(GOVERNANCE, noReaderText())];
  if (!present(ports.home, ports.identity, ports.atomic)) return [];
  const layers = oldLayersWithNodeId(ports);
  if (layers.length === 0 || !present(ports.transport)) return [];
  const nodeId = await currentNodeId({ transport: ports.transport, identity: ports.identity });
  return nodeId === null ? [] : renamedLines(renamesOf({ layers, nodeId, identity: ports.identity }));
}

export const doctorChecks = (ports) => (typeof ports.governance?.read === "function" ? governanceChecks(ports) : renameChecks(ports));
