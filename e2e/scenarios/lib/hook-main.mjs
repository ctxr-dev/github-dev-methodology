import { readFileSync } from "node:fs";
import { loadSeams } from "./seams.mjs";

const SLOW_MACHINE_DEADLINE_MS = 120_000;

const [scripts, client, event] = process.argv.slice(2);
const { load, masker } = await loadSeams(scripts);
const { runHook } = await load("clients/hook.mjs");
const payload = JSON.parse(readFileSync(0, "utf8"));
const answer = await runHook({ client, event, payload, env: process.env, ports: { masker, deadlineMs: SLOW_MACHINE_DEADLINE_MS } });
process.stdout.write(`${JSON.stringify(answer)}\n`);
