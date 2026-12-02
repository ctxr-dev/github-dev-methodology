import assert from "node:assert/strict";
import { describeCall } from "./calls.mjs";
import { holding } from "./leak.mjs";
import { BRANCH, USER_SLUG } from "./world.mjs";

const OWN_REPOSITORY = new RegExp(`^/repos/${USER_SLUG}(/|$)`);

export const outboundCalls = (world, from) => world.calls().slice(from).filter((entry) => entry.kind === "api" && !OWN_REPOSITORY.test(entry.path ?? ""));

export const outboundTexts = (entry) => [entry.path ?? "", JSON.stringify(entry.query ?? {}), JSON.stringify(entry.body ?? null)];

export function assertCallsLeakNothing(calls, names, what = "an outbound call") {
  assert.ok(calls.length > 0, "no outbound call was recorded, so the leak check proves nothing");
  const leaks = calls.map((entry) => ({ call: describeCall(entry), names: holding(outboundTexts(entry), names) })).filter((row) => row.names.length > 0);
  assert.deepEqual(leaks, [], `${what} carried names of the user repository`);
}

export const forkHistory = (c) => c.world.gitOk(["log", "-p", "--all", "--format=fuller"], { cwd: c.fork.path });

export const forkTree = (c) => c.world.gitOk(["ls-tree", "-r", "--name-only", BRANCH], { cwd: c.fork.path });
