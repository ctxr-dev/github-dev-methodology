import { Worker } from "node:worker_threads";
import { withDeadline } from "./deadline.js";

export const START_DEADLINE_MS = 30000;

export const WORKER_SOURCE = `
const { parentPort, workerData } = require("node:worker_threads");
const WARM_UP = { session_id: "warm-up", cwd: workerData.cwd, tool_name: "bash", tool_input: { command: "ls" }, tool_use_id: "warm-up", has_ui: false, tool_response: { content: [{ type: "text", text: "warm-up" }], details: {}, isError: false } };
const message = (error) => String((error && error.message) || error);
let hook = null;
const loaded = import(workerData.hookUrl).then(async (module) => {
  hook = module;
  if (workerData.ports.home !== null) await module.runHook({ client: "omp", event: "PostToolUse", payload: WARM_UP, env: process.env, ports: { ...workerData.ports, startedAt: Date.now() } });
  parentPort.postMessage({ ready: true });
}).catch((error) => parentPort.postMessage({ ready: false, error: message(error) }));
parentPort.on("message", async ({ id, payload, ports }) => {
  try {
    await loaded;
    if (hook === null) throw new Error("the hook module did not load");
    const answer = await hook.runHook({ client: "omp", event: "PostToolUse", payload, env: process.env, ports });
    parentPort.postMessage({ id, out: answer.out });
  } catch (error) {
    parentPort.postMessage({ id, error: message(error) });
  }
});
`;

export function createMaskHost({ hookUrl, cwd, startPorts, source = WORKER_SOURCE, startDeadlineMs = START_DEADLINE_MS }) {
  let channel = null;
  let sequence = 0;

  function open() {
    const worker = new Worker(source, { eval: true, workerData: { hookUrl, cwd, ports: startPorts() } });
    const opened = { worker, dead: false, ready: null, waiting: new Map() };
    const fail = (error) => {
      opened.dead = true;
      for (const settle of opened.waiting.values()) settle({ error: error?.message ?? "the masking worker ended" });
      opened.waiting.clear();
    };
    opened.ready = new Promise((resolve) => {
      opened.waiting.set("ready", resolve);
    });
    worker.on("message", (message) => {
      const key = message.ready === undefined ? message.id : "ready";
      opened.waiting.get(key)?.(message);
      opened.waiting.delete(key);
    });
    worker.on("error", fail);
    worker.on("exit", () => fail(null));
    worker.unref();
    return opened;
  }

  async function ensure() {
    if (channel === null || channel.dead) channel = open();
    const current = channel;
    const hello = await withDeadline(current.ready, startDeadlineMs).catch(() => ({ ready: false, error: "the masking worker did not start in time" }));
    if (hello.ready !== true) {
      discard(current);
      throw new Error(`calmer: the masking worker did not start: ${hello.error}`);
    }
    return current;
  }

  function discard(current) {
    current.dead = true;
    if (channel === current) channel = null;
    current.worker.terminate().catch(() => undefined);
  }

  async function run({ payload, ports }) {
    const current = await ensure();
    sequence += 1;
    const id = sequence;
    const answer = new Promise((resolve) => current.waiting.set(id, resolve));
    current.worker.postMessage({ id, payload, ports });
    const reply = await answer;
    if (reply.error !== undefined) {
      discard(current);
      throw new Error(`calmer: the masking worker failed: ${reply.error}`);
    }
    return reply.out;
  }

  const start = async () => {
    await ensure();
  };
  const close = async () => {
    const current = channel;
    channel = null;
    if (current !== null) {
      current.dead = true;
      await current.worker.terminate();
    }
  };
  const abandon = () => {
    if (channel !== null) discard(channel);
  };

  return Object.freeze({ start, run, close, abandon });
}
