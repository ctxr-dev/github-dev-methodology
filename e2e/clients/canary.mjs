import { readFileSync } from "node:fs";
import { readStamp } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/canary.mjs";
import { check } from "./evidence.mjs";

const wholeSecond = (ms) => Math.floor(ms / 1000) * 1000;

export function readStamps({ home, client, read = readFileSync }) {
  const ports = { home, read };
  return { pre: readStamp(ports, "hook-pre", client), post: readStamp(ports, "hook-post", client) };
}

export function canaryChecks({ stamps, startedAt }) {
  const since = wholeSecond(startedAt);
  const stale = (stamp, kind) => (stamp === null ? `no ${kind} stamp exists` : `the ${kind} stamp is older than the run`);
  return [
    check("the pre hook stamped the canary during the run", stamps.pre !== null && stamps.pre >= since, stale(stamps.pre, "hook-pre")),
    check("the result hook stamped the canary during the run", stamps.post !== null && stamps.post >= since, stale(stamps.post, "hook-post")),
  ];
}
