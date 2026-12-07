import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ensureKey } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/allow.mjs";
import { forkUrlIds, recordRemote, urlIdentity } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/scanrecord.mjs";
import { newEnv } from "./helpers.mjs";

const FORK = "https://github.com/Alex/Calmer.git";
const OWN_FORK = "https://github.com/alex/widgets.git";
const UPSTREAM_REPO = "github.com/ctxr-dev/calmer";
const OWN_REPO = "github.com/acme/widgets";
const record = (env, key, repo, name, url) => recordRemote({ ...env, key, repo, name, urlId: urlIdentity(url) });

test("one repository has one identity whatever the case of its owner and name", () => {
  const forms = [FORK, "https://github.com/alex/calmer", "https://GitHub.com/ALEX/CALMER.git", "git@github.com:Alex/Calmer.git"];
  assert.equal(new Set(forms.map(urlIdentity)).size, 1);
  assert.notEqual(urlIdentity(FORK), urlIdentity("https://github.com/alex/other.git"));
  assert.notEqual(urlIdentity(FORK), urlIdentity("https://gitlab.com/alex/calmer.git"));
});

test("the fork identities are those of the remote named fork in the record of the repository asked for, and of no other remote or repository", async () => {
  const env = newEnv();
  const key = await ensureKey(env);
  await record(env, key, UPSTREAM_REPO, "fork", FORK);
  await record(env, key, UPSTREAM_REPO, "origin", "https://github.com/ctxr-dev/calmer.git");
  await record(env, key, OWN_REPO, "fork", OWN_FORK);
  assert.deepEqual([...forkUrlIds({ ...env, key, repo: UPSTREAM_REPO })], [urlIdentity(FORK)]);
  assert.deepEqual([...forkUrlIds({ ...env, key, repo: OWN_REPO })], [urlIdentity(OWN_FORK)]);
});

test("a fresh install has no fork identities and no error", () => {
  const env = newEnv();
  assert.deepEqual([...forkUrlIds({ ...env, key: Buffer.alloc(32, 1), repo: UPSTREAM_REPO })], []);
});

test("without a key no record can be trusted, so no identity is held", async () => {
  const env = newEnv();
  const key = await ensureKey(env);
  await record(env, key, UPSTREAM_REPO, "fork", FORK);
  assert.equal(forkUrlIds({ ...env, key: null, repo: UPSTREAM_REPO }).size, 0);
});

test("an entry whose MAC does not hold is not trusted", async () => {
  const env = newEnv();
  const key = await ensureKey(env);
  await record(env, key, UPSTREAM_REPO, "fork", FORK);
  const path = join(env.home, "state", "scan", "remotes", "github.com__ctxr-dev__calmer.json");
  const file = JSON.parse(readFileSync(path, "utf8"));
  file.remotes[0].urlId = urlIdentity("https://github.com/alex/other.git");
  writeFileSync(path, JSON.stringify(file));
  assert.equal(forkUrlIds({ ...env, key, repo: UPSTREAM_REPO }).size, 0);
});
