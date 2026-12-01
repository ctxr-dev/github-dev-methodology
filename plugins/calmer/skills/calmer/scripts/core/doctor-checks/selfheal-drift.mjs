import { join } from "node:path";
import { loadRows } from "../drift/contracts.mjs";
import { fill, loadCopy } from "../drift/copy.mjs";
import { describeGroup } from "../drift/notice.mjs";
import { attentionGroups, worstSeverity } from "../drift/state.mjs";
import { loadDriftState } from "../drift/store.mjs";
import { runDoctorCheck, tableOf } from "../drift/tiers.mjs";

const SKILL_ASSETS = (skillDir) => ({ contracts: join(skillDir, "assets", "contracts"), copy: join(skillDir, "assets", "drift-copy"), data: join(skillDir, "assets", "data", "secrets") });

export async function driftCheck({ home, skillDir, now, exec, probes = [], vars = {}, rows }) {
  const dirs = SKILL_ASSETS(skillDir);
  const copy = loadCopy(dirs.copy);
  const table = tableOf(rows ?? loadRows(dirs.contracts), probes);
  const loaded = loadDriftState(home);
  const done = await runDoctorCheck({ rows: table, probes, loaded, vars, exec, now, dataDir: dirs.data });
  const groups = attentionGroups(done.state);
  const lines = groups.map((group) => describeGroup(group, table, copy).text);
  const skipped = done.results.filter((result) => result.status === "unknown").map((result) => fill(copy.notChecked, { name: result.row.id, detail: result.detail }));
  const unusable = loaded.status !== "ok" && loaded.status !== "missing";
  const broken = groups.some((group) => worstSeverity(group) === "broken");
  const level = broken || unusable || groups.length > 0 || skipped.length > 0 ? "warn" : "ok";
  const text = [...lines, ...skipped, ...(unusable ? [copy.damaged] : [])];
  return { id: "drift", level, loud: broken || unusable, message: text.length === 0 ? copy.list.empty : text.join("\n"), lines: text, state: done.state };
}
