import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { identityFeed } from "../../plugins/calmer/skills/calmer/scripts/core/config/identity-feed.mjs";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/worktrees-leases.mjs";
import { repoId } from "../../plugins/calmer/skills/calmer/scripts/core/identity.mjs";
import { writeFiles } from "../seams/lib/tmp.mjs";
import { git, makeEnv } from "./lib/env.mjs";

const LAYER = `${JSON.stringify({ v: 2, scope: "repo", set: {} })}\n`;
const OTHER_ROOT = "89abcdef0123456789abcdef0123456789abcdef";
const STALE = Object.freeze({ host: "local", owner: null, repo: "0123456789abcdef" });
const STALE_TOO = Object.freeze({ host: "local", owner: null, repo: "fedcba9876543210" });

function localEnv(t) {
  const env = makeEnv(t);
  git(env.repo, "remote", "remove", "origin");
  return env;
}

const identityIn = (env, cwd) => identityFeed({ exec: env.exec, cwd }).identity;
const portsIn = (env, cwd, exec = env.exec) => ({ home: env.home, env: {}, cwd, exec, atomic: env.atomic, identity: identityIn(env, cwd) });
const layerDirOf = (env, identity) => join(env.home, "repos", identity.host, ...(identity.owner === null ? [] : [identity.owner]), identity.repo);
const recordOf = (env, identity) => join(layerDirOf(env, identity), "fingerprint.json");
const rootOf = (cwd) => git(cwd, "rev-list", "--max-parents=0", "HEAD");
const withLayer = (env, identity) => writeFiles(layerDirOf(env, identity), { "config.json": LAYER });
const withRecord = (env, identity, record) => writeFiles(layerDirOf(env, identity), { "fingerprint.json": `${typeof record === "string" ? record : JSON.stringify(record)}\n` });
const linesOf = (lines, id) => lines.filter((line) => line.id === id);
const readRecord = (env, identity) => JSON.parse(readFileSync(recordOf(env, identity), "utf8"));
const moveFolder = (env, name) => {
  const target = join(env.base, name);
  renameSync(env.repo, target);
  return target;
};

const checksOf = (ports) => {
  try {
    return doctorChecks(ports);
  } catch (error) {
    return [{ id: "threw", level: "threw", message: error.message }];
  }
};

test("doctor stores the first commit beside the layer of a repository with no origin, says so once and never rewrites it", (t) => {
  const env = localEnv(t);
  const identity = identityIn(env, env.repo);
  withLayer(env, identity);
  const first = linesOf(doctorChecks(portsIn(env, env.repo)), "folder-recorded");
  assert.deepEqual(first.map((line) => line.level), ["ok"]);
  assert.match(first[0].message, /^Calmer stored the first commit of this repository, so that it can find these settings again if the folder moves\.$/);
  assert.deepEqual(readRecord(env, identity), { v: 2, rootCommit: rootOf(env.repo) });
  const before = readFileSync(recordOf(env, identity));
  assert.deepEqual(linesOf(doctorChecks(portsIn(env, env.repo)), "folder-recorded"), []);
  assert.equal(readFileSync(recordOf(env, identity)).equals(before), true);
});

test("doctor stores nothing for a repository with no layer, so no file appears for nothing to lose", (t) => {
  const env = localEnv(t);
  const identity = identityIn(env, env.repo);
  const lines = doctorChecks(portsIn(env, env.repo));
  assert.equal(existsSync(layerDirOf(env, identity)), false);
  assert.deepEqual(linesOf(lines, "folder-recorded").concat(linesOf(lines, "folder-moved")), []);
});

test("doctor stores nothing for a repository that has an origin", (t) => {
  const env = makeEnv(t);
  const identity = identityIn(env, env.repo);
  assert.equal(repoId(identity), "github.com/acme/widgets");
  withLayer(env, identity);
  assert.deepEqual(linesOf(doctorChecks(portsIn(env, env.repo)), "folder-recorded"), []);
  assert.equal(existsSync(recordOf(env, identity)), false);
});

test("doctor keeps a record that holds another first commit and the keys it holds", (t) => {
  const env = localEnv(t);
  const identity = identityIn(env, env.repo);
  withLayer(env, identity);
  withRecord(env, identity, { v: 2, rootCommit: OTHER_ROOT, nodeId: "R_kgDOAbCdEf" });
  const before = readFileSync(recordOf(env, identity));
  assert.deepEqual(linesOf(doctorChecks(portsIn(env, env.repo)), "folder-recorded"), []);
  assert.equal(readFileSync(recordOf(env, identity)).equals(before), true);
});

test("a repository with no commit stores nothing and offers nothing", (t) => {
  const env = localEnv(t);
  const empty = join(env.base, "empty");
  mkdirSync(empty);
  git(empty, "init", "-q", "-b", "main");
  const identity = identityIn(env, empty);
  withLayer(env, identity);
  withLayer(env, STALE);
  withRecord(env, STALE, { v: 2, rootCommit: rootOf(env.repo) });
  const lines = doctorChecks(portsIn(env, empty));
  assert.deepEqual(linesOf(lines, "folder-recorded").concat(linesOf(lines, "folder-moved")), []);
  assert.equal(existsSync(recordOf(env, identity)), false);
});

test("once the first commit is stored doctor does not walk the history again", (t) => {
  const env = localEnv(t);
  withLayer(env, identityIn(env, env.repo));
  doctorChecks(portsIn(env, env.repo));
  const walked = [];
  const exec = { ...env.exec, binary: (name) => env.exec.binary(name), run: (name, args, options) => (walked.push(args.join(" ")), env.exec.run(name, args, options)) };
  doctorChecks(portsIn(env, env.repo, exec));
  assert.deepEqual(walked.filter((args) => args.includes("rev-list")), []);
});

test("a record that cannot be created is reported as a failed store and the other lines stay", (t) => {
  const env = localEnv(t);
  const identity = identityIn(env, env.repo);
  withLayer(env, identity);
  symlinkSync(join(env.base, "nowhere"), recordOf(env, identity));
  const lines = checksOf(portsIn(env, env.repo));
  const failed = linesOf(lines, "folder-recorded");
  assert.deepEqual(failed.map((line) => line.level), ["fail"]);
  assert.match(failed[0].message, /^the fingerprint could not be stored: .*symlink/);
  assert.deepEqual(lines.filter((line) => line.id !== "folder-recorded").map((line) => line.id), ["worktrees-root", "client-roots", "client-snippets"]);
});

test("a moved folder whose first commit matches a layer with settings is offered config move", (t) => {
  const env = localEnv(t);
  const before = identityIn(env, env.repo);
  withLayer(env, before);
  doctorChecks(portsIn(env, env.repo));
  const target = moveFolder(env, "moved");
  const after = identityIn(env, target);
  assert.notEqual(after.repo, before.repo);
  const found = linesOf(doctorChecks(portsIn(env, target)), "folder-moved");
  assert.deepEqual(found.map((line) => line.level), ["warn"]);
  assert.equal(found[0].message, `This folder has no Calmer settings, but ${repoId(before)} holds the settings of a repository with the same first commit, so the folder may have moved. Run: calmer config move ${repoId(before)} ${repoId(after)} to see a preview. Nothing moves until the user agrees and you run it again with --apply <preview-id>.`);
});

test("a layer that holds another first commit is not offered", (t) => {
  const env = localEnv(t);
  withLayer(env, STALE);
  withRecord(env, STALE, { v: 2, rootCommit: OTHER_ROOT });
  assert.deepEqual(linesOf(doctorChecks(portsIn(env, env.repo)), "folder-moved"), []);
});

test("a layer with a first commit but no settings is not offered", (t) => {
  const env = localEnv(t);
  withRecord(env, STALE, { v: 2, rootCommit: rootOf(env.repo) });
  assert.deepEqual(linesOf(doctorChecks(portsIn(env, env.repo)), "folder-moved"), []);
});

test("a repository that already has settings is not offered another layer", (t) => {
  const env = localEnv(t);
  withLayer(env, STALE);
  withRecord(env, STALE, { v: 2, rootCommit: rootOf(env.repo) });
  const own = identityIn(env, env.repo);
  withLayer(env, own);
  withRecord(env, own, { v: 2, rootCommit: rootOf(env.repo) });
  assert.deepEqual(linesOf(doctorChecks(portsIn(env, env.repo)), "folder-moved"), []);
});

test("a layer of a repository with an origin is not offered to a repository with no origin", (t) => {
  const env = localEnv(t);
  const hosted = { host: "github.com", owner: "acme", repo: "widgets" };
  withLayer(env, hosted);
  withRecord(env, hosted, { v: 2, rootCommit: rootOf(env.repo), nodeId: "R_kgDOAbCdEf" });
  assert.deepEqual(linesOf(doctorChecks(portsIn(env, env.repo)), "folder-moved"), []);
});

test("two layers with the same first commit are both offered, in name order", (t) => {
  const env = localEnv(t);
  for (const identity of [STALE_TOO, STALE]) {
    withLayer(env, identity);
    withRecord(env, identity, { v: 2, rootCommit: rootOf(env.repo) });
  }
  const found = linesOf(doctorChecks(portsIn(env, env.repo)), "folder-moved");
  assert.deepEqual(found.map((line) => /config move (\S+) /.exec(line.message)[1]), ["local/0123456789abcdef", "local/fedcba9876543210"]);
});

test("a record in a newer format, one that is not JSON and one with a bad version are skipped without a line and left as they are", (t) => {
  const env = localEnv(t);
  const rootCommit = rootOf(env.repo);
  const skipped = [STALE, STALE_TOO, { ...STALE, repo: "00000000000000aa" }];
  const records = [{ v: 3, rootCommit }, "{ not json", { v: 1, rootCommit }];
  skipped.forEach((identity, index) => {
    withLayer(env, identity);
    withRecord(env, identity, records[index]);
  });
  const snapshot = () => skipped.map((identity) => readdirSync(layerDirOf(env, identity)).map((name) => [name, readFileSync(join(layerDirOf(env, identity), name), "utf8")]));
  const before = snapshot();
  const lines = checksOf(portsIn(env, env.repo));
  assert.deepEqual(linesOf(lines, "threw"), []);
  assert.deepEqual(linesOf(lines, "folder-moved"), []);
  assert.deepEqual(snapshot(), before);
});

test("a layer that has settings and no stored first commit is skipped without a line", (t) => {
  const env = localEnv(t);
  withLayer(env, STALE);
  assert.deepEqual(linesOf(doctorChecks(portsIn(env, env.repo)), "folder-moved"), []);
  assert.deepEqual(readdirSync(layerDirOf(env, STALE)), ["config.json"]);
});
