import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const OMP_HOST = fileURLToPath(new URL("./omp-host.mjs", import.meta.url));
const RECORDED = (client) => JSON.parse(readFileSync(new URL(`../../../tests/fixtures/live/clients/${client}-hooks.json`, import.meta.url), "utf8"));
const WRAPPED = Object.freeze({
  claude: { file: "hooks.json", variable: "CLAUDE_PLUGIN_ROOT" },
  codex: { file: "codex-hooks.json", variable: "PLUGIN_ROOT" },
});

const claudeHead = (note) => {
  const match = /sits after ([a-z_, ]+?) and ([a-z_]+)\./.exec(note);
  return [...match[1].split(", "), match[2]];
};

export const recordedKeys = () => ({
  claude: [...claudeHead(RECORDED("claude").results.toolNameOffset.note), "tool_name", "tool_input", "tool_use_id"],
  codex: RECORDED("codex").results.payload.keysByEvent.PreToolUse,
  omp: RECORDED("omp").results.payload.eventKeys.filter((key) => !key.includes(" ")),
});

export function claudePayload({ command, cwd, session, callId }) {
  return { session_id: session, transcript_path: join(cwd, ".claude", `${callId}.jsonl`), cwd, permission_mode: "default", effort: "medium", hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command }, tool_use_id: callId };
}

export function codexPayload({ command, cwd, session, callId }) {
  return { session_id: session, turn_id: `turn-${callId}`, transcript_path: join(cwd, ".codex", `${callId}.jsonl`), cwd, hook_event_name: "PreToolUse", model: "gpt-5", permission_mode: "bypassPermissions", tool_name: "Bash", tool_input: { command }, tool_use_id: callId };
}

export const ompEvent = ({ command, callId }) => ({ type: "tool_call", toolName: "bash", toolCallId: callId, input: { command } });

export async function pool(items, width, work) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(width, items.length) }, async () => {
      while (next < items.length) {
        const at = next++;
        results[at] = await work(items[at], at);
      }
    }),
  );
  return results;
}

function decisionOf(result) {
  if (result.status !== 0) return { decision: "error", reason: `exit ${result.status}: ${result.stderr.slice(0, 300)}` };
  const text = result.stdout.trim();
  if (text === "") return { decision: "allow", reason: "" };
  try {
    const out = JSON.parse(text).hookSpecificOutput ?? {};
    return { decision: out.permissionDecision ?? "error", reason: out.permissionDecisionReason ?? "" };
  } catch {
    return { decision: "error", reason: `unreadable output: ${text.slice(0, 300)}` };
  }
}

export async function runWrapped(world, client, calls, { cwd, session, width }) {
  const { file, variable } = WRAPPED[client];
  const wrapper = JSON.parse(readFileSync(join(world.product.plugin, "hooks", file), "utf8")).hooks.PreToolUse[0].hooks[0].command;
  const build = client === "claude" ? claudePayload : codexPayload;
  return pool(calls, width, async ({ id, command }, at) => {
    const payload = build({ command, cwd, session: session.id, callId: `call-${at}` });
    const result = await world.runAsync("sh", ["-c", wrapper], { cwd, input: JSON.stringify(payload), extra: { [variable]: world.product.plugin, ...session.env } });
    return { id, ...decisionOf(result) };
  });
}

export async function runOmp(world, calls, { cwd, session, hasUI, width }) {
  const input = calls.map(({ id, command }, at) => JSON.stringify({ id, event: ompEvent({ command, callId: `call-${at}` }), cwd, hasUI, sessionId: session.id })).join("\n");
  const result = await world.runAsync(process.execPath, [OMP_HOST, world.product.plugin, String(width)], { cwd, input, extra: session.env });
  if (result.status !== 0) throw new Error(`the OMP host exited ${result.status}: ${result.stderr}`);
  const answers = new Map(result.stdout.split("\n").filter(Boolean).map((line) => JSON.parse(line)).map((entry) => [entry.id, entry]));
  return calls.map(({ id }) => answers.get(id) ?? { id, decision: "error", reason: "the OMP host gave no answer" });
}

const ruleOf = (reason) => /^([a-z0-9-]+): /.exec(reason)?.[1] ?? null;

function plainReason(reason) {
  try {
    return JSON.parse(`"${reason}"`);
  } catch {
    return reason;
  }
}

export function mismatchOf(row, actual) {
  const reason = row.client.startsWith("omp") && actual.decision !== "allow" ? plainReason(actual.reason) : actual.reason;
  const { decision, rule, reason: wantReason, finds, absent, stricterDenyOk } = row.expect;
  const found = [];
  const actualRule = ruleOf(reason);
  const stricter = stricterDenyOk === true && actual.decision === "deny" && actualRule !== rule;
  if (decision !== undefined && actual.decision !== decision && !stricter) found.push(`decision ${actual.decision}${actualRule === null ? "" : ` (${actualRule})`}, expected ${decision}`);
  if (rule !== undefined && actualRule !== rule && !stricter) found.push(`rule ${actualRule}, expected ${rule}`);
  if (wantReason !== undefined && reason !== wantReason) found.push(`reason ${JSON.stringify(reason)}`);
  if (finds !== undefined && actual.decision !== "allow" && actualRule !== finds) found.push(`rule ${actualRule}, expected ${finds}`);
  if (absent !== undefined && actualRule === absent) found.push(`${absent} fired`);
  return found.length === 0 ? null : found.join("; ");
}
