import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { STALE_EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/leases/chain.mjs";
import { holderOf } from "../../plugins/calmer/skills/calmer/scripts/core/leases/holder.mjs";
import { LeaseError, checkRecord, newRecord } from "../../plugins/calmer/skills/calmer/scripts/core/leases/record.mjs";
import { SEED } from "../seams/lib/masker.mjs";
import { SESSION_A, makeEnv } from "./lib/env.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const IDENTITY = { host: "github.com", owner: "acme", repo: "widgets" };
const base = (over = {}) => ({ key: "ABC-1", branch: "feat/x", path: "/tmp/wt/feat-x", commonDir: "/tmp/repo/.git", epoch: 1, state: "held", client: "claude", sessionId: "s1", now: 1_700_000_000_000, ...over });

test("only a creating record has the creator fields", () => {
  assert.deepEqual(checkRecord(newRecord(base({ state: "creating", creator: { pid: 12, start: "Mon Dec  1 06:00:00 2026" } }))), []);
  assert.deepEqual(checkRecord(newRecord(base())), []);
  assert.ok(checkRecord({ ...newRecord(base()), creator_pid: 1, creator_start: "x" }).some((line) => line.includes("creator_pid is not a field")));
  assert.ok(checkRecord({ ...newRecord(base({ state: "creating", creator: { pid: 1, start: "x" } })), creator_pid: undefined }).length > 0);
});

test("a record with a wrong shape, state, path or epoch is invalid", () => {
  const good = newRecord(base());
  for (const [field, value] of [["state", "weird"], ["path", "relative/dir"], ["epoch", 0], ["client", "vim"], ["session_id", "a\nb"], ["v", 1]]) assert.ok(checkRecord({ ...good, [field]: value }).length > 0, field);
  assert.ok(checkRecord(good, { epoch: 2 }).some((line) => line.includes("does not match the file name")));
  assert.ok(checkRecord([]).length > 0);
});

test("a stale epoch is refused and the chain is unchanged", async (t) => {
  const env = makeEnv(t);
  const kit = env.kit();
  const dir = kit.chains.dirOf(IDENTITY, "ABC-1");
  const first = await kit.chains.append(dir, { head: null, record: newRecord(base()) });
  assert.equal(first.ok, true);
  const second = await kit.chains.append(dir, { head: null, record: newRecord(base({ sessionId: "s2" })) });
  assert.deepEqual({ ok: second.ok, stale: second.stale }, { ok: false, stale: true });
  assert.equal(STALE_EXIT, 5);
  assert.deepEqual(readdirSync(dir), ["1.json"]);
  assert.equal(kit.chains.read(dir).head.session_id, "s1");
  await assert.rejects(kit.chains.append(dir, { head: first.record, record: newRecord(base({ epoch: 5 })) }), LeaseError);
});

test("a truncated record is quarantined and the chain reads from the valid records", async (t) => {
  const env = makeEnv(t);
  const kit = env.kit();
  const dir = kit.chains.dirOf(IDENTITY, "ABC-1");
  const first = await kit.chains.append(dir, { head: null, record: newRecord(base()) });
  writeFileSync(join(dir, "2.json"), '{"v": 2, "key": "ABC');
  const chain = kit.chains.read(dir);
  assert.equal(chain.head.epoch, 1);
  assert.equal(chain.quarantined.length, 1);
  assert.ok(readdirSync(dir).some((name) => name.startsWith("2.json.corrupt-")));
  const next = await kit.chains.append(dir, { head: first.record, record: newRecord(base({ epoch: 2, state: "released" })) });
  assert.equal(next.ok, true);
});

test("a poisoned record is moved aside and never trusted", async (t) => {
  const env = makeEnv(t);
  const kit = env.kit();
  const dir = kit.chains.dirOf(IDENTITY, "ABC-1");
  await kit.chains.append(dir, { head: null, record: newRecord(base()) });
  writeFileSync(join(dir, "2.json"), JSON.stringify({ ...newRecord(base({ epoch: 2 })), path: "../../etc/passwd", state: "held" }));
  const chain = kit.chains.read(dir);
  assert.equal(chain.head.epoch, 1);
  assert.equal(chain.quarantined.length, 1);
  const names = readdirSync(dir);
  assert.ok(names.includes("1.json") && !names.includes("2.json") && names.some((name) => name.startsWith("2.json.invalid-")));
});

test("a record that holds a token-shaped value is refused before anything is written", async (t) => {
  const env = makeEnv(t);
  const kit = env.kit();
  const dir = kit.chains.dirOf(IDENTITY, "ABC-1");
  await assert.rejects(kit.chains.append(dir, { head: null, record: newRecord(base({ branch: `feat/${SEED}` })) }), /token-shaped/);
  assert.equal(existsSync(dir), false);
});

test("a held lease never expires by itself", async (t) => {
  const env = makeEnv(t);
  const kit = env.kit();
  const dir = kit.chains.dirOf(IDENTITY, "ABC-1");
  await kit.chains.append(dir, { head: null, record: newRecord(base({ now: Date.parse("2025-01-01T00:00:00Z") })) });
  env.clock.now = Date.parse("2026-12-01T00:00:00Z");
  assert.equal(kit.chains.read(dir).head.state, "held");
});

test("the holder is the root session id and only a main agent leases for itself", () => {
  assert.deepEqual(holderOf({ client: "omp", id: "child", agentKind: "subagent", parentId: "root" }), { holder: "root", sessionId: "child", client: "omp", leasesForItself: false });
  assert.deepEqual(holderOf(SESSION_A), { holder: "sess-A", sessionId: "sess-A", client: "claude", leasesForItself: true });
  assert.equal(holderOf({ client: "claude", id: "shared", agentKind: "subagent", parentId: null }).holder, "shared");
});

test("sixteen processes race for one key and exactly one wins", async (t) => {
  const env = makeEnv(t);
  const startAt = String(Date.now() + 1500);
  const runs = Array.from({ length: 16 }, (_, index) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(HERE, "lib/claimer.mjs"), env.home, "RACE-1", `s${index}`, startAt], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(JSON.parse(out)) : reject(new Error(`claimer ${index} exited ${code}`))));
  }));
  const results = await Promise.all(runs);
  const winners = results.filter((item) => item.ok);
  assert.equal(winners.length, 1);
  const dir = env.kit().chains.dirOf(IDENTITY, "RACE-1");
  assert.deepEqual(readdirSync(dir), ["1.json"]);
  assert.equal(JSON.parse(readFileSync(join(dir, "1.json"), "utf8")).session_id, winners[0].session);
});
