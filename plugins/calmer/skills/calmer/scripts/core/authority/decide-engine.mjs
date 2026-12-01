import { askFinding, interpreterFindings, unresolvedFindings } from "./decide-unresolved.mjs";
import { groupingForms } from "./grouping.mjs";
import { lockHits } from "./lock-classify.mjs";
import { askOutcome } from "./lock-matrix.mjs";
import { ACTIONS, terminalReason } from "./lock-reasons.mjs";
import { capReason, denyReason, withClosing } from "./reason-text.mjs";
import { mcpFindings, sendFindings, sendSegments } from "./send-class.mjs";
import { strictest } from "./severity.mjs";
import { unwrap } from "./unwrap.mjs";

const CLIENTS = new Set(["claude", "codex", "omp"]);
const COMMIT_ADVICE = "write the message with -m in single quotes or with -F <file>, not in a heredoc, not in $(…) and not with a backtick in double quotes";

const failure = (row = null) => ({ decision: "deny", rule: "decide-error", reason: denyReason("decide-error", "This call", "Calmer could not judge it"), unit: null, row });

export function requireContext(context) {
  if (!CLIENTS.has(context?.client)) throw new TypeError(`decide: unknown client: ${context?.client}`);
  if (!Array.isArray(context.patterns)) throw new TypeError("decide: context.patterns is required");
  return context;
}

export function normalizeCall(call) {
  if (typeof call === "string") return { kind: "shell", tool: "shell", text: call };
  if (call === null || typeof call !== "object") throw new TypeError("decide: the call is a string or an object");
  if (call.tool === "mcp") return { ...call, kind: "mcp" };
  if (call.tool === "shell" || (typeof call.text === "string" && call.path === undefined)) return { ...call, kind: "shell" };
  return { ...call, kind: "file" };
}

export function flattenRows(modules) {
  const seen = new Set();
  const rows = [];
  for (const module of modules) {
    if (!Array.isArray(module?.rows)) throw new TypeError("decide: a row module exports no rows");
    for (const row of module.rows) {
      if (typeof row.match !== "function") throw new TypeError(`decide: row ${row.id} has no match`);
      if (seen.has(row.id)) throw new TypeError(`decide: row ${row.id} is listed twice`);
      seen.add(row.id);
      rows.push(row);
    }
  }
  return rows;
}

function mapAsk(finding, context) {
  if (finding.decision !== "ask" || finding.mapped === true) return finding;
  const outcome = askOutcome(context.client, context.cap);
  if (outcome === "ask") return finding;
  const reason = outcome === "codex" && finding.codexReason !== undefined ? finding.codexReason : terminalReason(finding.rule, finding.action ?? "do this", outcome, finding.command ?? null);
  return { ...finding, decision: "deny", reason, mapped: true };
}

const finish = (finding) => ({ ...finding, reason: capReason(finding.decision === "deny" ? withClosing(finding.reason) : finding.reason) });

const published = ({ rule, decision, reason, unit = null, authorityChange }) => (authorityChange === undefined ? { rule, decision, reason, unit } : { rule, decision, reason, unit, authorityChange });

export function finalize(found, context) {
  const finished = found.map((finding) => finish(mapAsk(finding, context)));
  const top = strictest(finished);
  if (top === null) return { decision: "allow", reason: "", rule: null, findings: [] };
  return { decision: top.decision, reason: top.reason, rule: top.rule, findings: finished.map(published) };
}

async function protectedOf(call, context) {
  if (typeof context.protectedVerdict !== "function") return { hits: [], exempt: new Set() };
  const verdict = await context.protectedVerdict(call, context);
  if (!Array.isArray(verdict?.hits)) throw new TypeError("decide: the protected verdict has no hits");
  return { hits: verdict.hits, exempt: new Set(verdict.exemptUnits ?? []) };
}

const protectedReason = (hit) => (hit.decision === "deny" ? denyReason(hit.rule, "This call", "it touches a protected file") : `${hit.rule}: Touch a protected file? It holds settings that Calmer guards. Continue?`);

const protectedFindings = (hits) => hits.map((hit) => ({ ...hit, reason: hit.reason ?? protectedReason(hit), unit: hit.unit ?? null }));

function classifier(context, hits) {
  const cache = new Map();
  return (unit) => {
    if (!cache.has(unit.id)) {
      const keys = new Set(lockHits(unit, context).map((entry) => ACTIONS[entry.action].key));
      cache.set(unit.id, { locks: [...keys], protectedPath: hits.some((hit) => hit.unit === undefined || hit.unit === null || hit.unit === unit.id) });
    }
    return cache.get(unit.id);
  };
}

function holdsOf(unit, context) {
  if (unit.call === null) return { holds: false, commit: false };
  const hits = lockHits(unit, context);
  const applies = unit.call.segments.some((segment) => segment.commands.some((command) => command.tool === "calmer" && command.apply !== null));
  return { holds: hits.length > 0 || applies || sendSegments(unit, context).length > 0, commit: hits.some((entry) => entry.id === "git-commit") };
}

function holdsTree(units, exempt, context) {
  const own = new Map(units.map((unit) => [unit.id, exempt.has(unit.id) ? { holds: false, commit: false } : holdsOf(unit, context)]));
  const children = new Map(units.map((unit) => [unit.id, units.filter((other) => other.parent === unit.id && other.id !== unit.id).map((other) => other.id)]));
  const reach = (id) => {
    const { holds, commit } = own.get(id);
    return children.get(id).map(reach).reduce((all, next) => ({ holds: all.holds || next.holds, commit: all.commit || next.commit }), { holds, commit });
  };
  return reach;
}

function formsOutsideHeredocs(call) {
  if (call.heredocs.length === 0) return call.forms;
  const chars = [...call.blanked];
  for (const heredoc of call.heredocs) {
    const stop = heredoc.closed ? call.text.indexOf(heredoc.delimiter, heredoc.to) + heredoc.delimiter.length : chars.length;
    for (let at = Math.max(heredoc.from - 1, 0); at < stop && at < chars.length; at += 1) chars[at] = " ";
  }
  return groupingForms(chars.join(""), call.segments);
}

function groupedFinding(units, exempt, context) {
  const reach = holdsTree(units, exempt, context);
  for (const unit of units) {
    if (unit.call === null || exempt.has(unit.id)) continue;
    const { holds, commit } = reach(unit.id);
    const heredocMessage = commit && unit.call.heredocs.length > 0;
    if (!holds || (formsOutsideHeredocs(unit.call).length === 0 && !heredocMessage)) continue;
    const trigger = commit ? `run this as its own call: ${COMMIT_ADVICE}` : "run this as its own call";
    return { decision: "deny", rule: "one-simple-command", reason: denyReason("one-simple-command", "This call", trigger), unit: unit.id };
  }
  return null;
}

async function runRows(rows, unit, context) {
  const found = [];
  for (const row of rows) {
    try {
      const result = await row.match(unit, context);
      if (result !== null && result !== undefined) found.push({ ...result, unit: unit.id });
    } catch {
      found.push(failure(row.id));
    }
  }
  return found;
}

const fileUnit = (call) => ({ id: 0, depth: 0, via: "call", parent: null, kind: "file-tool", text: "", call: null, wrapper: null, source: null, flavor: null, tool: call.tool, path: call.path });

function prepare(context, units, hits) {
  const prepared = { ...context, units, markers: context.markers ?? [] };
  prepared.classify = classifier(prepared, hits);
  return prepared;
}

async function judgeShell(rows, call, context, protectedResult) {
  if (typeof call.text !== "string") return [askFinding("no-command", "run a call with no command", "Run a call that holds no command? Calmer cannot tell what it does. Continue?")];
  const { units, unresolved } = unwrap(call.text, { cwd: context.cwd, ...context.ports });
  const { exempt } = protectedResult;
  const prepared = prepare(context, units, protectedResult.hits);
  const grouped = groupedFinding(units, exempt, prepared);
  if (grouped !== null) return [grouped];
  const live = units.filter((unit) => !exempt.has(unit.id));
  const found = [];
  for (const unit of live) found.push(...(await runRows(rows, unit, prepared)), ...interpreterFindings(unit, prepared));
  const refused = new Set(found.filter((finding) => finding.decision === "deny").map((finding) => finding.unit));
  const scanned = live.filter((unit) => !refused.has(unit.id));
  found.push(...unresolvedFindings(unresolved.filter((entry) => !exempt.has(entry.unit)), prepared), ...(await sendFindings(scanned, prepared)));
  return found;
}

async function judgeFile(rows, call, context, protectedResult) {
  const unit = fileUnit(call);
  if (protectedResult.exempt.has(unit.id)) return [];
  return runRows(rows, unit, prepare(context, [unit], protectedResult.hits));
}

const JUDGES = { shell: judgeShell, mcp: (rows, call, context) => mcpFindings(call, context), file: judgeFile };

export function createDecider(modules) {
  const rows = flattenRows(modules);
  return async function decide(rawCall, rawContext) {
    const context = requireContext(rawContext);
    try {
      const call = normalizeCall(rawCall);
      const protectedResult = await protectedOf(call, context);
      const found = await JUDGES[call.kind](rows, call, context, protectedResult);
      return finalize([...found, ...protectedFindings(protectedResult.hits)], context);
    } catch {
      return finalize([failure()], context);
    }
  };
}
