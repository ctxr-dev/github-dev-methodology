import { readFileSync } from "node:fs";
import { loadSeams } from "./seams.mjs";

const [scripts, client, event] = process.argv.slice(2);
const { load, masker } = await loadSeams(scripts);
const { runHook } = await load("clients/hook.mjs");
const payload = JSON.parse(readFileSync(0, "utf8"));
const answer = await runHook({ client, event, payload, env: process.env, ports: { masker } });
process.stdout.write(`${JSON.stringify(answer)}\n`);
