import { interpreterFindings, askFinding, unresolvedFindings } from "./decide-unresolved.mjs";
import { lockHits } from "./lock-classify.mjs";
import { askOutcome } from "./lock-matrix.mjs";
import { ACTIONS, TERMINAL_LINE, terminalReason } from "./lock-reasons.mjs";
import { mcpFindings, sendFindings, sendSegments } from "./send-class.mjs";
import { strictest } from "./severity.mjs";
import { oneSimpleCommand } from "./tokenize.mjs";
import { unwrap } from "./unwrap.mjs";

const CLIENTS = new Set(["claude", "codex", "omp"]);
const COMMIT_ADVICE = "write the message with -m in single quotes or with -F <file>, not in a heredoc, not in $(…) and not with a backtick in double quotes";

const failure = (row = null) => ({ decision: "deny", rule: "decide-error", reason: `decide-error: This call is blocked: Calmer could not judge it. ${TERMINAL_LINE}.`, unit: null, row });

export function requireContext(context) {
  if (!CLIENTS.has(context?.client)) throw new TypeError(`decide: unknown client: ${context?.client}`);
  if (!Array.isArray(context.patterns)) throw new TypeError("decide: context.patterns is required");
  return context;
}

export const normalizeCall = (call) => (typeof call === "string" ? { tool: "shell", text: call } : { tool: "shell", ...call });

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

const published = ({ rule, decision, reason, unit = null, authorityChange }) => (authorityChange === undefined ? { rule, decision, reason, unit } : { rule, decision, reason, unit, authorityChange });

export function finalize(found, context) {
  const mapped = found.map((finding) => mapAsk(finding, context));
  const top = strictest(mapped);
  if (top === null) return { decision: "allow", reason: "", rule: null, findings: [] };
  return { decision: top.decision, reason: top.reason, rule: top.rule, findings: mapped.map(published) };
}

async function protectedOf(call, context) {
  if (typeof context.protectedVerdict !== "function") return { hits: [] };
  const verdict = await context.protectedVerdict(call, context);
  if (!Array.isArray(verdict?.hits)) throw new TypeError("decide: the protected verdict has no hits");
  return { hits: verdict.hits };
}

const protectedFindings = (hits) => hits.map((hit) => ({ ...hit, reason: hit.reason ?? `${hit.rule}: ${hit.decision === "deny" ? `This call is blocked: it touches a protected file. ${TERMINAL_LINE}.` : "Touch a protected file? It holds settings that Calmer guards. Continue?"}`, unit: hit.unit ?? null }));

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
  return { holds: hits.length > 0 || applies || sendSegments(unit, context).length > 0, commit: hits.some((entry) => entry.action === "commit") };
}

function holdsTree(units, context) {
  const own = new Map(units.map((unit) => [unit.id, holdsOf(unit, context)]));
  const children = new Map(units.map((unit) => [unit.id, units.filter((other) => other.parent === unit.id && other.id !== unit.id).map((other) => other.id)]));
  const reach = (id) => {
    const { holds, commit } = own.get(id);
    return children.get(id).map(reach).reduce((all, next) => ({ holds: all.holds || next.holds, commit: all.commit || next.commit }), { holds, commit });
  };
  return reach;
}

function groupedFinding(units, context) {
  const reach = holdsTree(units, context);
  for (const unit of units) {
    if (unit.call === null) continue;
    const { holds, commit } = reach(unit.id);
    if (!oneSimpleCommand(unit.call, { rows: [() => holds] }).deny) continue;
    const text = commit ? `run this as its own call: ${COMMIT_ADVICE}.` : "run this as its own call.";
    return { decision: "deny", rule: "one-simple-command", reason: `one-simple-command: ${text}`, unit: unit.id };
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

async function judgeShell(rows, call, context, hits) {
  if (typeof call.text !== "string") return [askFinding("no-command", "run a call with no command", "Run a call that holds no command? Calmer cannot tell what it does. Continue?")];
  const { units, unresolved } = unwrap(call.text, { cwd: context.cwd, ...context.ports });
  const prepared = { ...context, units, markers: context.markers ?? [] };
  prepared.classify = classifier(prepared, hits);
  const grouped = groupedFinding(units, prepared);
  if (grouped !== null) return [grouped];
  const found = [];
  for (const unit of units) found.push(...(await runRows(rows, unit, prepared)), ...interpreterFindings(unit, prepared));
  found.push(...unresolvedFindings(unresolved, prepared), ...(await sendFindings(units, prepared)));
  return found;
}

export function createDecider(modules) {
  const rows = flattenRows(modules);
  return async function decide(rawCall, rawContext) {
    const context = requireContext(rawContext);
    const call = normalizeCall(rawCall);
    try {
      const { hits } = await protectedOf(call, context);
      const found = call.tool === "shell" ? await judgeShell(rows, call, context, hits) : call.tool === "mcp" ? await mcpFindings(call, context) : [];
      return finalize([...found, ...protectedFindings(hits)], context);
    } catch {
      return finalize([failure()], context);
    }
  };
}
