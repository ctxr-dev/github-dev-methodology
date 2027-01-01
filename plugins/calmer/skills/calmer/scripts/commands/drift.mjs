import { userInfo } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createExec } from "../core/exec.mjs";
import { createFsAtomic, loadSinks } from "../core/fs-atomic.mjs";
import { EXIT } from "../core/output.mjs";
import { accountFolder, calmerHome } from "../core/paths.mjs";
import { loadRows } from "../core/drift/contracts.mjs";
import { fill, loadCopy, loadReportOffer } from "../core/drift/copy.mjs";
import { describeGroup } from "../core/drift/notice.mjs";
import { writeReport } from "../core/drift/report.mjs";
import { GROUP_ID, attentionGroups, setStatus } from "../core/drift/state.mjs";
import { loadDriftState, saveDriftState } from "../core/drift/store.mjs";
import { runDoctorCheck, runSessionCheck, tableOf } from "../core/drift/tiers.mjs";
import { driftVars } from "../core/drift/vars.mjs";
import { sessionCheckDue } from "../core/drift/cap.mjs";

export const meta = {
  description: "see what changed in the tools Calmer relies on, and write a report about it",
  surfaces: "none",
  needs: [],
  usage: "calmer drift [check [--session] | report <id> | dismiss <id>]",
  canary: { args: ["report", "zz"] },
};

const SKILL = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const refusal = (text, exit = EXIT.usage) => ({ exit, errors: [{ message: text }], lines: [text] });

function dependencies(ctx = {}) {
  const home = ctx.home ?? calmerHome(accountFolder());
  const probes = ctx.probes?.() ?? [];
  const account = ctx.account ?? accountFolder();
  return {
    home,
    atomic: ctx.atomic ?? (home === null ? null : createFsAtomic({ sinks: loadSinks(join(SKILL, "assets", "sinks")) })),
    now: new Date(ctx.now ?? Date.now()).toISOString(),
    copy: ctx.copy ?? loadCopy(join(SKILL, "assets", "drift-copy")),
    reportOffer: ctx.reportOffer ?? (() => loadReportOffer(SKILL)),
    probes,
    rows: tableOf(ctx.rows ?? loadRows(join(SKILL, "assets", "contracts")), probes),
    exec: ctx.exec ?? (home === null ? null : createExec({ home })),
    vars: { ...driftVars({ skillDir: SKILL, account, env: ctx.env ?? process.env }), ...(ctx.vars ?? {}) },
    dataDir: ctx.dataDir ?? join(SKILL, "assets", "data", "secrets"),
    who: ctx.who ?? { home: accountFolder(), user: userInfo().username },
  };
}

function stateProblem(loaded, copy) {
  if (loaded.status === "newer") return refusal(copy.newer, EXIT.incompatible);
  if (loaded.status === "corrupt" || loaded.status === "unreadable") return refusal(copy.damaged, EXIT.error);
  return null;
}

const statusOf = (group) => (group.status === "open" ? "open" : group.status);

async function list({ home, copy, rows }) {
  const loaded = loadDriftState(home);
  const problem = stateProblem(loaded, copy);
  if (problem !== null) return problem;
  const groups = loaded.status === "ok" ? attentionGroups(loaded.state) : [];
  const lines = groups.length === 0 ? [copy.list.empty] : groups.map((group) => fill(copy.list.line, { id: group.id, status: statusOf(group), text: describeGroup(group, rows, copy).text }));
  return { exit: EXIT.ok, lines, data: { groups: groups.map((group) => ({ id: group.id, status: group.status })) } };
}

const tally = (results) => ({ count: results.length, broken: results.filter((r) => r.status === "broken").length, warned: results.filter((r) => r.status === "warn").length, skipped: results.filter((r) => r.status === "unknown").length });

async function check(args, deps) {
  const { home, atomic, copy, rows, probes, exec, vars, now, dataDir } = deps;
  if (atomic === null || exec === null) return refusal(copy.damaged, EXIT.error);
  const loaded = loadDriftState(home);
  const problem = stateProblem(loaded, copy);
  if (problem !== null) return problem;
  if (args.includes("--session") && !sessionCheckDue(loaded, now)) return { exit: EXIT.ok, lines: [], data: { ran: false } };
  const run = args.includes("--session") ? runSessionCheck : runDoctorCheck;
  const done = await run({ rows, probes, loaded, vars, exec, now, dataDir });
  await saveDriftState({ atomic, home, loaded, state: done.state });
  const counts = tally(done.results);
  const skipped = done.results.filter((result) => result.status === "unknown").map((result) => fill(copy.notChecked, { name: result.row.id, detail: result.detail }));
  return { exit: EXIT.ok, lines: [fill(copy.checked, counts), ...skipped], data: { ran: true, ...counts } };
}

async function report(args, deps) {
  const { home, atomic, copy, rows, now, who, reportOffer } = deps;
  const loaded = loadDriftState(home);
  const problem = stateProblem(loaded, copy);
  if (problem !== null) return problem;
  const group = loaded.status === "ok" ? attentionGroups(loaded.state).find((candidate) => candidate.id === args[1]) : undefined;
  if (group === undefined) return refusal(fill(copy.unknownGroup, { id: args[1] }));
  const shown = describeGroup(group, rows, copy);
  if (!shown.offersReport) return { exit: EXIT.ok, lines: [shown.text], data: { id: group.id, written: false } };
  const written = await writeReport({ atomic, home, group, rows, copy, now, who });
  setStatus(loaded.state, group.id, "reported", now);
  await saveDriftState({ atomic, home, loaded, state: loaded.state });
  const offer = reportOffer();
  return { exit: EXIT.ok, lines: [fill(copy.reported, { path: written.path }), offer], data: { id: group.id, written: true, path: written.path, offer } };
}

async function dismiss(args, deps) {
  const { home, atomic, copy, now } = deps;
  const loaded = loadDriftState(home);
  const problem = stateProblem(loaded, copy);
  if (problem !== null) return problem;
  const known = loaded.status === "ok" && loaded.state.groups[args[1]] !== undefined;
  if (!known) return refusal(fill(copy.unknownGroup, { id: args[1] }));
  setStatus(loaded.state, args[1], "dismissed", now);
  await saveDriftState({ atomic, home, loaded, state: loaded.state });
  return { exit: EXIT.ok, lines: [fill(copy.dismissed, { id: args[1] })], data: { id: args[1] } };
}

const VERBS = { check, report, dismiss };

export async function run(args, ctx) {
  const verb = args[0];
  if (verb !== undefined && VERBS[verb] === undefined) return refusal(`calmer: usage: ${meta.usage}`);
  if ((verb === "report" || verb === "dismiss") && !GROUP_ID.test(String(args[1]))) return refusal(`calmer: usage: ${meta.usage}`);
  const deps = dependencies(ctx);
  if (deps.home === null || deps.atomic === null) return refusal("calmer: calmer is not set up on this machine: run calmer init", EXIT.error);
  return verb === undefined ? list(deps) : VERBS[verb](args, deps);
}
