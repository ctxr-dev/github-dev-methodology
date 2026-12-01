import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { answers, ok } from "./lib/cli.mjs";
import { createWorld } from "./lib/world.mjs";

const PROCESSES = 4;
const ITEMS_PER_PLAN = 2;
const RETRY_AFTER_MS = 2000;
const SPACING_MS = 1000;
const SPACING_AFTER_STRIKE_MS = 2 * SPACING_MS;
const MIN_JITTER_MS = 400;
const byStart = (a, b) => a.start - b.start;

function planOf(number) {
  const items = [{ key: `E${number}`, title: `Storm epic ${number}`, type: "Epic" }];
  for (let child = 1; child < ITEMS_PER_PLAN; child += 1) items.push({ key: `T${number}-${child}`, title: `Storm task ${number}-${child}`, parent: `E${number}` });
  return { plan_id: `storm-${number}`, repo: "acme/widgets", items };
}

function violationsOf({ calls, limited, jitter }) {
  const violations = [];
  const gateStart = limited.end + jitter;
  const gateEnd = limited.end + RETRY_AFTER_MS - jitter;
  for (const call of calls.filter((entry) => entry !== limited && entry.start >= gateStart && entry.start <= gateEnd)) {
    violations.push(`${call.operation ?? call.argv} started ${call.start - limited.end} ms after the secondary limit, inside its ${RETRY_AFTER_MS} ms gate`);
  }
  const writes = calls.filter((entry) => entry.write).sort(byStart);
  for (let at = 1; at < writes.length; at += 1) {
    const gap = writes[at].start - writes[at - 1].start;
    if (gap < SPACING_MS - jitter) violations.push(`writes ${at - 1} and ${at} started ${gap} ms apart, under the ${SPACING_MS} ms spacing`);
  }
  const after = writes.filter((entry) => entry.start > limited.end);
  const span = after.at(-1).start - after[0].start;
  const needed = (after.length - 1) * SPACING_AFTER_STRIKE_MS - jitter;
  if (span < needed) violations.push(`the ${after.length} writes after the limit spanned ${span} ms, under the ${needed} ms that the doubled spacing needs`);
  return violations;
}

test("four processes write at once through a secondary limit: one write is limited, every process waits on the shared gate, writes stay paced and each issue is made once", async (t) => {
  const world = createWorld(t, { handlers: ["e2e-work-items"] });
  const repo = world.repo();
  ok(world.calmer(["init", "--answers", answers(["Q1.1", "flow"])], { cwd: repo.dir }), "init with the task tree");
  const folder = join(world.sandbox.root, "plans");
  mkdirSync(folder, { recursive: true });
  const manifests = Array.from({ length: PROCESSES }, (_, index) => {
    const path = join(folder, `plan-${index + 1}.json`);
    writeFileSync(path, JSON.stringify(planOf(index + 1)));
    return path;
  });
  const startedAt = Date.now();
  world.calmer(["--help"], { cwd: repo.dir });
  const jitter = Math.max(MIN_JITTER_MS, 2 * (Date.now() - startedAt));
  world.gh.inject({ kind: "secondary-limit", when: { operation: "CreateIssue" }, times: 1, retryAfter: RETRY_AFTER_MS / 1000 });
  const results = await Promise.all(manifests.map((path) => world.calmerGhAsync(["plan", "sync", path], { cwd: repo.dir })));
  results.forEach((result, index) => {
    ok(result, `plan sync ${index + 1}`);
    assert.match(result.stdout, new RegExp(`plan storm-${index + 1}: ${ITEMS_PER_PLAN} created, 0 adopted, 0 unchanged`));
  });
  const calls = world.timing();
  const limited = calls.filter((entry) => entry.status === 403);
  assert.equal(limited.length, 1, "one secondary limit was injected");
  assert.equal(limited[0].operation, "CreateIssue");
  const writes = calls.filter((entry) => entry.write);
  assert.equal(writes.length, PROCESSES * ITEMS_PER_PLAN + 1, "every item is written once and the limited write is sent again");
  assert.deepEqual(writes.filter((entry) => entry !== limited[0]).map((entry) => entry.status), Array(PROCESSES * ITEMS_PER_PLAN).fill(200));
  const violations = violationsOf({ calls, limited: limited[0], jitter });
  console.log(`storm: ${PROCESSES} processes, ${writes.length} writes, ${limited.length} secondary limit, ${violations.length} violations`);
  assert.deepEqual(violations, []);
  const issues = world.gh.world().workItems.issues["acme/widgets"];
  assert.equal(issues.length, PROCESSES * ITEMS_PER_PLAN);
  assert.equal(new Set(issues.map((issue) => issue.title)).size, PROCESSES * ITEMS_PER_PLAN);
  assert.equal(existsSync(join(world.home, "state", "github.com", "fake-user", "ratelimit.sqlite")), true);
});
