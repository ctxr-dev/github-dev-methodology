import { readFileSync } from "node:fs";
import { loadSeams } from "./seams.mjs";

const DEADLINE_MS = 120_000;

const [scripts, client] = process.argv.slice(2);
const { load } = await loadSeams(scripts);
const { runHook } = await load("clients/hook.mjs");
const payloads = JSON.parse(readFileSync(0, "utf8"));

async function judged(payload) {
  try {
    const answer = await runHook({ client, event: "PreToolUse", payload, env: process.env, ports: { deadlineMs: DEADLINE_MS } });
    return { decision: answer.d, reason: answer.r ?? "" };
  } catch (error) {
    return { decision: "error", reason: `the hook threw: ${error?.message ?? error}` };
  }
}

const answers = [];
for (const payload of payloads) answers.push(await judged(payload));
process.stdout.write(JSON.stringify(answers));
process.exit(0);
