import { escapeReason } from "../skills/calmer/scripts/clients/answer.mjs";
import { accountFolder, calmerHome } from "../skills/calmer/scripts/core/paths.mjs";
import { checkedDecision } from "./answers.js";
import { withDeadline } from "./deadline.js";
import { CLIENT, WATCHDOG_MS, createHandlers } from "./handlers.js";
import { createMaskHost } from "./maskhost.js";
import { createSession } from "./session.js";
import { createStamps } from "./stamps.js";

const DEFAULT_HOOK_URL = new URL("../skills/calmer/scripts/clients/hook.mjs", import.meta.url).href;
const WARM_UP_CALL = Object.freeze({ session_id: "warm-up", tool_name: "bash", tool_input: { command: "ls" }, tool_use_id: "warm-up", has_ui: false });

async function warmUp({ runHook, ports, env, cwd, now, watchdogMs }) {
  if (ports.home === null) return;
  const payload = { ...WARM_UP_CALL, cwd };
  const answer = checkedDecision(await withDeadline(runHook({ client: CLIENT, event: "PreToolUse", payload, env, ports: { ...ports, startedAt: now() } }), watchdogMs));
  if (answer.d !== "allow") throw new Error("calmer: the hook did not allow its own warm-up call");
}

export async function start({ hookUrl = DEFAULT_HOOK_URL, account = accountFolder(), env = process.env, cwd = process.cwd(), now = Date.now, fallback, watchdogMs = WATCHDOG_MS, ...tuning } = {}) {
  const { runHook } = await import(hookUrl);
  const portsOf = () => ({ account, home: calmerHome(account) });
  const stamps = createStamps({ client: CLIENT, now });
  await warmUp({ runHook, ports: portsOf(), env, cwd, now, watchdogMs });
  const maskHost = createMaskHost({ hookUrl, cwd, startPorts: () => ({ ...portsOf(), startedAt: Date.now() }), ...tuning.mask });
  await maskHost.start();
  const handlers = createHandlers({ portsOf, runHook, stamps, maskHost, escapeReason, fallback, env, now, watchdogMs, ...tuning.handlers });
  const session = createSession({ portsOf, runHook, stamps, env, now, watchdogMs });
  return Object.freeze({ ...handlers, ...session, close: maskHost.close });
}
