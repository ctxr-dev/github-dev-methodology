import { fileURLToPath } from "node:url";
import { WIRING, shippedHook } from "./clients.mjs";
import { claudePayload, codexPayload } from "./payloads.mjs";

const OMP_HOST = fileURLToPath(new URL("./omp-host.mjs", import.meta.url));
const BATCH_HOOK = fileURLToPath(new URL("./matrix-batch.mjs", import.meta.url));
const SHARD = 60;
const SLOW = /too slow to check|hook is broken/;

export const SESSION_IDS = Object.freeze({ claude: "e2e-claude", codex: "e2e-codex", omp: "e2e-omp" });

export const slow = ({ decision, reason }) => decision === "error" || SLOW.test(reason);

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

function plainReason(reason) {
  try {
    return JSON.parse(`"${reason}"`);
  } catch {
    return reason;
  }
}

function hookPayload(client, { command, cwd, callId }) {
  if (client === "claude") return claudePayload({ command, cwd, session: SESSION_IDS.claude, callId });
  if (client === "codex") return codexPayload({ command, cwd, session: SESSION_IDS.codex, callId });
  return { session_id: SESSION_IDS.omp, cwd, tool_name: "bash", tool_input: { command }, tool_use_id: callId, has_ui: client === "omp" };
}

const shardsOf = (count) => Array.from({ length: Math.ceil(count / SHARD) }, (_, shard) => Array.from({ length: Math.min(SHARD, count - shard * SHARD) }, (__, offset) => shard * SHARD + offset));

export async function judgeInProcess(world, client, { commands, cwd, width }) {
  const hookClient = client.startsWith("omp") ? "omp" : client;
  const shards = shardsOf(commands.length);
  const judged = await pool(shards, width, async (shard) => {
    const payloads = shard.map((index) => hookPayload(client, { command: commands[index], cwd, callId: `call-${index}` }));
    const result = await world.runAsync(process.execPath, [BATCH_HOOK, world.product.scripts, hookClient], { cwd, input: JSON.stringify(payloads) });
    if (result.status !== 0) return shard.map(() => ({ decision: "error", reason: `the hook driver exited ${result.status}: ${result.stderr.slice(0, 300)}` }));
    return JSON.parse(result.stdout);
  });
  return shards.flatMap((shard, at) => judged[at]);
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

export async function judgeLaunched(world, client, { commands, cwd, width }) {
  const hook = shippedHook(world, client);
  const extra = { [WIRING[client].root]: world.product.plugin };
  return pool(commands, width, async (command, at) => {
    const payload = JSON.stringify((client === "claude" ? claudePayload : codexPayload)({ command, cwd, session: SESSION_IDS[client], callId: `call-${at}` }));
    return decisionOf(await world.runAsync("sh", ["-c", hook], { cwd, input: payload, extra }));
  });
}

function ompAnswer(answer) {
  if (answer.asked.length > 0) return { decision: "ask", reason: plainReason(answer.asked[0].text) };
  return answer.blocked ? { decision: "deny", reason: plainReason(answer.reason ?? "") } : { decision: "allow", reason: "" };
}

export async function judgeOmp(world, { commands, cwd, hasUI, width }) {
  const shards = shardsOf(commands.length);
  const judged = await pool(shards, width, async (shard) => {
    const calls = shard.map((index) => ({ tool: "bash", input: { command: commands[index] } }));
    const result = await world.runAsync(process.execPath, [OMP_HOST, world.product.plugin], { cwd, input: JSON.stringify({ calls, hasUI, confirm: false }) });
    if (result.status !== 0) return shard.map(() => ({ decision: "error", reason: `the OMP host exited ${result.status}: ${result.stderr.slice(0, 300)}` }));
    return JSON.parse(result.stdout).map(ompAnswer);
  });
  return shards.flatMap((shard, at) => judged[at]);
}
