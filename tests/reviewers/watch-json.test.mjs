import assert from "node:assert/strict";
import { test } from "node:test";
import { main } from "../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { createOutput } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { createFakeProvider } from "../helpers/fake-provider.mjs";
import { person, requestedRow, snapshotOf } from "./lib/snapshots.mjs";

const identity = { host: "github.com", owner: "o", repo: "r" };
const dana = { dana: { kind: "human", who: "dana", id: "id-dana", when: "always", rules: {} } };
const passthrough = { mask: async (text) => text };

function watched(argv, { releaseExit = 0 } = {}) {
  const provider = createFakeProvider();
  provider.changeHost.snapshot = async () => snapshotOf({ requested: [requestedRow(person("dana"), "2026-12-01T09:05:00.000Z")] });
  provider.changeHost.pullFor = async () => ({ number: 7 });
  const written = { out: [], err: [] };
  const output = createOutput({ out: (text) => written.out.push(text), err: (text) => written.err.push(text), masker: passthrough });
  let time = Date.parse("2026-12-01T09:25:00.000Z");
  const fields = {
    changeHost: provider.changeHost, identity, lease: { key: "ENG-12", branch: "fix/eng-12" },
    runtime: { config: (key) => ({ "review.reviewers": dana })[key] },
    now: () => time, sleep: async (ms) => { time += ms; }, random: () => 0.5, releaseKey: async (key) => ({ exit: releaseExit, lines: [`released ${key}`] }),
  };
  const done = main(argv, { output, loadMasker: async () => passthrough, makeContext: async (base) => ({ ...base, ...fields }) });
  return { done, written };
}

const linesOf = (written) => written.out.join("").split("\n").filter((line) => line !== "");
const isJson = (line) => {
  try {
    JSON.parse(line);
    return true;
  } catch {
    return false;
  }
};

test("pr watch with the global --json prints only JSON on stdout, one envelope at the end", async () => {
  const { done, written } = watched(["pr", "watch", "7", "--bounded", "5", "--json"]);
  assert.equal(await done, 0);
  const lines = linesOf(written);
  assert.ok(lines.length >= 1);
  assert.equal(lines.every(isJson), true, lines.join("\n"));
  const parsed = lines.map((line) => JSON.parse(line));
  const last = parsed.at(-1);
  assert.deepEqual(Object.keys(last).sort(), ["data", "errors", "ok", "proto", "warnings"]);
  assert.equal(last.ok, true);
  assert.equal(parsed.slice(0, -1).every((line) => line.event !== undefined && line.ok === undefined), true);
});

test("pr watch with --events prints one JSON object per change and no text", async () => {
  const { done, written } = watched(["pr", "watch", "7", "--bounded", "5", "--events"]);
  assert.equal(await done, 0);
  const lines = linesOf(written);
  assert.ok(lines.length >= 1);
  for (const line of lines) assert.doesNotThrow(() => JSON.parse(line), line);
});

test("pr watch without a json flag still prints the text lines", async () => {
  const { done, written } = watched(["pr", "watch", "7", "--bounded", "5"]);
  assert.equal(await done, 0);
  assert.match(linesOf(written)[0], /^2026-12-01T09:25:00\.000Z #7 review: review_pending/);
  assert.equal(linesOf(written).at(-1), "PR 7 waits on dana since 2026-12-01 09:05 UTC, nothing for you yet.");
});

test("a lease release that fails under --json is told on stderr and leaves stdout as JSON only", async () => {
  const { done, written } = watched(["pr", "watch", "7", "--bounded", "5", "--json"], { releaseExit: 1 });
  assert.equal(await done, 1);
  assert.equal(linesOf(written).every(isJson), true);
  assert.match(written.err.join(""), /released ENG-12/);
});
