import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ensureKey } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { forkUrlIds, recordRemote, urlIdentity } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/scanrecord.mjs";
import { newEnv } from "./helpers.mjs";

const FORK = "https://github.com/Alex/Calmer.git";
const OTHER = "https://github.com/alex/other.git";
const UPSTREAM_REPO = "github.com/ctxr-dev/calmer";
const record = (env, key, repo, name, url) => recordRemote({ ...env, key, repo, name, urlId: urlIdentity(url) });
const remotesFolder = (env) => join(env.home, "state", "scan", "remotes");

test("one repository has one identity whatever the case of its owner and name", () => {
  const forms = [FORK, "https://github.com/alex/calmer", "https://GitHub.com/ALEX/CALMER.git", "git@github.com:Alex/Calmer.git"];
  assert.equal(new Set(forms.map(urlIdentity)).size, 1);
  assert.notEqual(urlIdentity(FORK), urlIdentity(OTHER));
  assert.notEqual(urlIdentity(FORK), urlIdentity("https://gitlab.com/alex/calmer.git"));
});

test("the fork identities are the identities of every remote named fork, across the repositories that have a record", async () => {
  const env = newEnv();
  const key = await ensureKey(env);
  await record(env, key, UPSTREAM_REPO, "fork", FORK);
  await record(env, key, "github.com/ctxr-dev/other", "fork", OTHER);
  await record(env, key, UPSTREAM_REPO, "origin", "https://github.com/ctxr-dev/calmer.git");
  assert.deepEqual([...forkUrlIds({ ...env, key })].sort(), [urlIdentity(FORK), urlIdentity(OTHER)].sort());
});

test("a fresh install has no fork identities and no error", () => {
  const env = newEnv();
  assert.deepEqual([...forkUrlIds({ ...env, key: Buffer.alloc(32, 1) })], []);
});

test("without a key no record can be trusted, so no identity is held", async () => {
  const env = newEnv();
  const key = await ensureKey(env);
  await record(env, key, UPSTREAM_REPO, "fork", FORK);
  assert.equal(forkUrlIds({ ...env, key: null }).size, 0);
});

test("an entry whose MAC does not hold is not trusted, and a file that is not a record is skipped", async () => {
  const env = newEnv();
  const key = await ensureKey(env);
  await record(env, key, UPSTREAM_REPO, "fork", FORK);
  const path = join(remotesFolder(env), "github.com__ctxr-dev__calmer.json");
  const file = JSON.parse(readFileSync(path, "utf8"));
  file.remotes[0].urlId = urlIdentity(OTHER);
  writeFileSync(path, JSON.stringify(file));
  writeFileSync(join(remotesFolder(env), "notes.txt"), "not a record");
  writeFileSync(join(remotesFolder(env), "broken.json"), "{");
  assert.equal(forkUrlIds({ ...env, key }).size, 0);
});

test("an error other than a missing folder is raised, so a caller that cannot read the record denies", () => {
  const env = newEnv();
  const list = () => {
    throw Object.assign(new Error("access denied"), { code: "EACCES" });
  };
  assert.throws(() => forkUrlIds({ ...env, key: Buffer.alloc(32, 1), list }), /access denied/);
});
