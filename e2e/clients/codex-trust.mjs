import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

export const REQUEST_TIMEOUT_MS = 60_000;
const CLIENT_INFO = Object.freeze({ name: "calmer-e2e-clients", version: "1.0.0" });
const SETTLED = new Set(["trusted", "managed"]);

function connect({ binary, env, cwd }) {
  const child = spawn(binary, ["app-server"], { env, cwd, stdio: ["pipe", "pipe", "ignore"] });
  const pending = new Map();
  let serial = 0;
  const failAll = (reason) => {
    for (const waiter of pending.values()) waiter.reject(new Error(reason));
    pending.clear();
  };
  createInterface({ input: child.stdout }).on("line", (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    const waiter = pending.get(message.id);
    if (waiter === undefined) return;
    pending.delete(message.id);
    if (message.error === undefined) waiter.resolve(message.result);
    else waiter.reject(new Error(`${waiter.method} failed: ${message.error.message ?? JSON.stringify(message.error)}`));
  });
  child.on("error", (error) => failAll(`codex app-server could not start: ${error.message}`));
  child.on("close", () => failAll("codex app-server ended before it answered"));
  const send = (message) => child.stdin.write(`${JSON.stringify(message)}\n`);
  return {
    request(method, params) {
      serial += 1;
      const id = serial;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error(`${method} did not answer in ${REQUEST_TIMEOUT_MS / 1000} seconds`));
        }, REQUEST_TIMEOUT_MS);
        pending.set(id, { method, resolve: (value) => (clearTimeout(timer), resolve(value)), reject: (error) => (clearTimeout(timer), reject(error)) });
        send({ id, method, params });
      });
    },
    notify: (method) => send({ method }),
    close: () => child.kill("SIGKILL"),
  };
}

async function listHooks(session, project) {
  const listed = await session.request("hooks/list", { cwds: [project] });
  const entries = listed.data ?? [];
  return { hooks: entries.flatMap((entry) => entry.hooks ?? []), notes: entries.flatMap((entry) => [...(entry.errors ?? []).map((item) => item.message ?? JSON.stringify(item)), ...(entry.warnings ?? [])]) };
}

const unsettled = (hooks) => hooks.filter((hook) => !SETTLED.has(hook.trustStatus));
const describe = (hooks) => hooks.map((hook) => `${hook.key} is ${hook.trustStatus}`).join("; ");

export async function trustHooks({ binary, env, cwd, project }) {
  const session = connect({ binary, env, cwd });
  try {
    await session.request("initialize", { clientInfo: CLIENT_INFO });
    session.notify("initialized");
    const before = await listHooks(session, project);
    if (before.hooks.length === 0) return { ok: false, problem: `Codex lists no hook for ${project}${before.notes.length === 0 ? "" : `: ${before.notes.join("; ")}`}` };
    const open = unsettled(before.hooks);
    if (open.length > 0) {
      const edits = open.map((hook) => ({ keyPath: `hooks.state."${hook.key}"`, value: { trusted_hash: hook.currentHash }, mergeStrategy: "upsert" }));
      await session.request("config/batchWrite", { edits, reloadUserConfig: true });
    }
    const after = await listHooks(session, project);
    const still = unsettled(after.hooks);
    return still.length === 0 ? { ok: true, hooks: after.hooks.length } : { ok: false, problem: `Codex still does not trust its hooks after the trust record was written: ${describe(still)}` };
  } catch (error) {
    return { ok: false, problem: error.message };
  } finally {
    session.close();
  }
}
