import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT, SKILL_DIR } from "../seams/lib/tmp.mjs";
import { loadGuardData } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-data.mjs";
import { checkRemoteRefs } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-checks.mjs";
import { derivedNearMisses, matchRemoteRefForm, matchRemoteRefPath, remoteRefNearMisses } from "../../plugins/calmer/skills/calmer/scripts/core/authority/remote-refs.mjs";

const guard = loadGuardData(join(SKILL_DIR, "assets/guard"));
const g = (text) => ["git", ...text.split(" ")];

const data = guard.remoteRefs;

test("the file holds one form for each part of the remote-ref row", () => {
  assert.deepEqual(data.forms.map((form) => form.id).sort(), ["config-remote-write", "fetch-refspec-tracking", "pull-refspec-tracking", "push-refspec-tracking", "remote-subcommand", "update-ref-tracking"]);
  assert.equal(data.namespace, "refs/remotes/");
  assert.deepEqual(data.files.patterns, ["refs/remotes/**", "packed-refs", "config"]);
  assert.deepEqual(data.files.bases, ["{gitdir}", "{commondir}"]);
});

test("every form named by case C79 is read as its own form", () => {
  const cases = {
    "update-ref refs/remotes/origin/x HEAD": "update-ref-tracking", "fetch . HEAD:refs/remotes/origin/x": "fetch-refspec-tracking", "push . HEAD:refs/remotes/origin/x": "push-refspec-tracking",
    "pull . HEAD:refs/remotes/origin/x": "pull-refspec-tracking", "config remote.origin.url u": "config-remote-write", "config --add remote.origin.url u": "config-remote-write",
    "config --unset remote.origin.url": "config-remote-write", "remote add x u": "remote-subcommand", "remote set-url origin u": "remote-subcommand",
    "remote rename origin up": "remote-subcommand", "remote remove origin": "remote-subcommand",
  };
  for (const [text, id] of Object.entries(cases)) assert.equal(matchRemoteRefForm(g(text), data), id, text);
});

test("the near misses of the spec are in the file and none of them is read as a form", () => {
  const listed = new Set(remoteRefNearMisses(data).map((words) => JSON.stringify(words)));
  const required = ["update-ref refs/heads/feature HEAD", "config --get remote.origin.url", "config get remote.origin.url", "remote -v", "remote show", "remote show origin", "fetch", "pull", "fetch origin"];
  for (const text of required) {
    assert.ok(listed.has(JSON.stringify(g(text))), "the file lacks the near miss " + text);
    assert.equal(matchRemoteRefForm(g(text), data), null, text);
  }
  assert.ok(derivedNearMisses(data).length >= 6);
  for (const words of derivedNearMisses(data)) assert.equal(matchRemoteRefForm(words, data), null, words.join(" "));
});

test("config keys compare in lowercase, an option value is skipped and both forms are read", () => {
  const write = ["config --global Remote.Origin.URL u", "config -f x.cfg remote.origin.url u", "config set --append remote.origin.fetch x", "config rename-section x remote.up", "config rename-section remote.up x", "config --rename-section remote.origin x", "config remote.pushDefault origin", "config --replace-all remote.origin.url u"];
  for (const text of write) assert.equal(matchRemoteRefForm(g(text), data), "config-remote-write", text);
  const pass = ["config -f remote.origin.url user.name x", "config set user.name remote.origin.url", "config --rename-section x y", "config --get-regexp ^remote", "config remote.origin.url", "config --unset user.name", "config -l"];
  for (const text of pass) assert.equal(matchRemoteRefForm(g(text), data), null, text);
});

test("a refspec destination decides, whatever the remote or the source", () => {
  const ask = ["push origin HEAD:refs/remotes/origin/x", "push --force-with-lease . HEAD:refs/remotes/origin/x", "fetch -o x . HEAD:refs/remotes/o/x", "update-ref -m why refs/remotes/o/x HEAD", "fetch . +a:refs/remotes/o/a b:refs/remotes/o/b"];
  for (const text of ask) assert.notEqual(matchRemoteRefForm(g(text), data), null, text);
  const pass = ["push origin refs/remotes/origin/x:refs/heads/x", "fetch origin refs/remotes/x", "update-ref refs/remotesx/o HEAD", "update-ref --stdin", "push . HEAD:refs/heads/x", "pull origin main"];
  for (const text of pass) assert.equal(matchRemoteRefForm(g(text), data), null, text);
  assert.equal(matchRemoteRefForm(["git"], data), null);
  assert.equal(matchRemoteRefForm(["hg", "push", ".", "HEAD:refs/remotes/o/x"], data), null);
});

test("the file forms cover the git directory and the common git directory and nothing else", () => {
  const dirs = ["/g/.git", "/c/.git"];
  assert.equal(matchRemoteRefPath("/g/.git/refs/remotes/o/x", data, dirs), "refs/remotes/**");
  assert.equal(matchRemoteRefPath("/c/.git/packed-refs", data, dirs), "packed-refs");
  assert.equal(matchRemoteRefPath("/c/.git/config", data, dirs), "config");
  for (const path of ["/g/.git/refs/heads/x", "/g/.gitx/config", "/g/.git/config.worktree", "/other/.git/config", "/g/.git/refs/remotesx/y"]) assert.equal(matchRemoteRefPath(path, data, dirs), null, path);
});

test("the check fails when the file and the rows disagree", () => {
  assert.deepEqual(checkRemoteRefs(data), []);
  const wrongPositive = structuredClone(data);
  wrongPositive.forms[0].positives.push(g("update-ref refs/heads/x HEAD"));
  assert.match(checkRemoteRefs(wrongPositive).join("\n"), /update-ref-tracking is read as no form/);
  const wrongNearMiss = structuredClone(data);
  wrongNearMiss.forms[0].nearMisses.push(g("remote add x y"));
  assert.match(checkRemoteRefs(wrongNearMiss).join("\n"), /near miss \[git remote add x y\] is read as remote-subcommand/);
  const noPair = structuredClone(data);
  noPair.forms[1].pairs = [];
  assert.match(checkRemoteRefs(noPair).join("\n"), /fetch-refspec-tracking carries no verb-and-subcommand pair/);
  const unknown = structuredClone(data);
  unknown.forms[2].match = "nothing";
  assert.match(checkRemoteRefs(unknown).join("\n"), /unknown matcher nothing/);
  const twice = structuredClone(data);
  twice.forms.push(structuredClone(twice.forms[0]));
  assert.match(checkRemoteRefs(twice).join("\n"), /listed twice/);
  const fileMiss = structuredClone(data);
  fileMiss.files.nearMisses.push("{gitdir}/config");
  assert.match(checkRemoteRefs(fileMiss).join("\n"), /file near miss/);
});
