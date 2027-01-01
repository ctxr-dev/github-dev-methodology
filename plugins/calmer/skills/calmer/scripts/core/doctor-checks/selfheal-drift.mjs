import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { rulesPath } from "../init/codex-rules.mjs";
import { loadRows } from "../drift/contracts.mjs";
import { fill, loadCopy } from "../drift/copy.mjs";
import { describeGroup } from "../drift/notice.mjs";
import { applyResults, attentionGroups, worstSeverity } from "../drift/state.mjs";
import { loadDriftState, repairDriftState, saveDriftState } from "../drift/store.mjs";
import { runDoctorCheck, tableOf } from "../drift/tiers.mjs";
import { toolListResults } from "../drift/tool-list.mjs";

const dirsOf = (skillDir) => ({ contracts: join(skillDir, "assets", "contracts"), copy: join(skillDir, "assets", "drift-copy"), data: join(skillDir, "assets", "data", "secrets") });

function rulesFileVar({ account, env = {}, exists = existsSync }) {
  if (typeof account !== "string" || account === "") return {};
  const path = rulesPath({ account, env });
  return exists(path) ? { rules_file: path } : {};
}

const varsOf = (ports, skillDir) => ({ plugin_root: join(skillDir, "..", ".."), cwd: ports.cwd, ...rulesFileVar(ports) });

async function loadState({ atomic, home }) {
  return atomic === undefined ? loadDriftState(home) : (await repairDriftState({ atomic, home })).loaded;
}

export async function driftCheck({ home, skillDir, now, exec, probes = [], vars = {}, rows, tools = {}, atomic }) {
  const dirs = dirsOf(skillDir);
  const copy = loadCopy(dirs.copy);
  const table = tableOf(rows ?? loadRows(dirs.contracts), probes);
  const loaded = await loadState({ atomic, home });
  const done = await runDoctorCheck({ rows: table, probes, loaded, vars, exec, now, dataDir: dirs.data });
  const listed = toolListResults(table, tools);
  applyResults(done.state, listed, now);
  if (atomic !== undefined) await saveDriftState({ atomic, home, loaded, state: done.state });
  const groups = attentionGroups(done.state);
  const changedTools = listed.filter((result) => result.status === "warn").map((result) => fill(copy.toolList, { client: result.row.client, detail: result.detail }));
  const skipped = done.results.filter((result) => result.status === "unknown").map((result) => fill(copy.notChecked, { name: result.row.id, detail: result.detail }));
  const unusable = loaded.status !== "ok" && loaded.status !== "missing";
  const broken = groups.some((group) => worstSeverity(group) === "broken");
  const text = [...groups.map((group) => describeGroup(group, table, copy).text), ...changedTools, ...skipped, ...(unusable ? [copy.damaged] : [])];
  const level = broken || unusable || text.length > 0 ? "warn" : "ok";
  return { id: "drift", level, loud: broken || unusable, message: text.length === 0 ? copy.list.empty : text.join("\n"), lines: text, state: done.state };
}

export async function doctorChecks(ports) {
  if (ports.home === null) return [];
  const skillDir = dirname(ports.assetsDir);
  const found = await driftCheck({ home: ports.home, skillDir, now: new Date(ports.now).toISOString(), exec: ports.exec, atomic: ports.atomic, probes: ports.probes?.() ?? [], vars: varsOf(ports, skillDir), ...(ports.tools === undefined ? {} : { tools: ports.tools }) });
  return { id: found.id, level: found.level, message: found.lines[0] ?? found.message, ...(found.lines.length > 1 ? { details: found.lines } : {}) };
}
