import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT, SKILL_DIR } from "../seams/lib/tmp.mjs";
import { loadGuardData } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-data.mjs";
import { checkSendForms } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-checks.mjs";
import { isRemoteOperand, matchSendForm } from "../../plugins/calmer/skills/calmer/scripts/core/authority/send-forms.mjs";

const guard = loadGuardData(join(SKILL_DIR, "assets/guard"));
const g = (text) => ["git", ...text.split(" ")];

const data = guard.sendForms;
const klass = (words) => matchSendForm(words, data.forms)?.class ?? null;

test("the send class has seven classes and the authority core owns the neutral five", () => {
  assert.equal(data.classes.length, 7);
  assert.deepEqual(data.classes.filter((entry) => entry.owner === "change-host").map((entry) => entry.id), ["gh-text", "gh-api"]);
  assert.deepEqual(data.classes.filter((entry) => entry.owner === "authority-core").map((entry) => entry.id), ["local", "push", "network", "publish", "mcp"]);
  assert.equal(data.heredoc, "inside-the-segment");
  assert.equal(data.limits.length, 2);
  assert.deepEqual(data.mcp, { scope: "every-tool", tiers: { read: [1], write: [1, 2] }, writeNames: "mcp-write-tools.json" });
});

test("the data check holds: each positive is read as its own form and each near miss as none", () => {
  assert.deepEqual(checkSendForms(data), []);
  for (const form of data.forms) assert.ok(form.positives.length >= 1 && form.nearMisses.length >= 1, form.id);
});

test("the scenarios of the spec", () => {
  const local = [g("commit -m fix:x"), g("commit -am fix:x"), g("commit -F msg.txt"), g("tag -m v1 v1")];
  for (const words of local) assert.equal(klass(words), "local", words.join(" "));
  assert.equal(klass(g("commit --amend --no-edit")), null);
  assert.equal(klass(g("push origin feature")), "push");
  const network = [["curl", "-d", "@body.json", "https://example.com"], ["curl", "-H", "Authorization: Bearer $T", "https://example.com"], ["scp", "a.txt", "host:/tmp"], ["nc", "host", "80"]];
  for (const words of network) assert.equal(klass(words), "network", words.join(" "));
  assert.equal(klass(["curl", "https://example.com"]), null);
  assert.equal(klass(["rsync", "-a", "a/", "b/"]), null);
  const publish = [["npm", "publish"], ["docker", "push", "img"], ["twine", "upload", "dist/*"], ["cargo", "publish"], ["gem", "push", "a.gem"], ["aws", "s3", "sync", ".", "s3://b"]];
  for (const words of publish) assert.equal(klass(words), "publish", words.join(" "));
  for (const words of [["npm", "test"], ["docker", "build", "."], ["aws", "s3", "ls"]]) assert.equal(klass(words), null, words.join(" "));
});

test("clusters, abbreviations of case, joined values and value skips are read", () => {
  assert.equal(klass(g("commit -qm x")), "local");
  assert.equal(klass(g("push --dry-run")), "push");
  assert.equal(klass(["curl", "--data-raw=x", "u"]), "network");
  assert.equal(klass(["curl", "-sSL", "-H", "AUTHORIZATION: token x", "u"]), "network");
  assert.equal(klass(["curl", "-H", "X-Authorization: y", "u"]), null);
  assert.equal(klass(["curl", "-X", "POST", "u"]), null);
  assert.equal(klass(["curl", "-o", "-d", "u"]), null);
  assert.equal(klass(["rsync", "-e", "ssh", "a/", "./b/"]), null);
  assert.equal(klass(["rsync", "a", "host:b"]), "network");
  assert.equal(klass(["aws", "--profile", "x", "s3", "cp", "a", "s3://b/a"]), "publish");
  assert.equal(klass(["aws", "s3", "ls", "cp"]), null);
  assert.equal(klass(["ssh-keygen", "-t", "ed25519"]), null);
  assert.equal(klass(["git", "status"]), null);
  assert.equal(klass([]), null);
});

test("a remote operand is a scheme or host:path and never a local path", () => {
  for (const word of ["host:/srv", "user@host:b", "rsync://host/m/", "ssh://u@h/p"]) assert.equal(isRemoteOperand(word), true, word);
  for (const word of ["./b/", "/tmp/b", "b/", "a/b:c"]) assert.equal(isRemoteOperand(word), false, word);
});

test("a row with no verb-and-subcommand pair fails the check, so the fallback list cannot skip it", () => {
  const broken = structuredClone(data);
  broken.forms[3].pairs = [];
  assert.match(checkSendForms(broken).join("\n"), /curl-payload carries no verb-and-subcommand pair/);
  const owner = structuredClone(data);
  owner.forms[0].class = "gh-text";
  assert.match(checkSendForms(owner).join("\n"), /does not own/);
  const wrongNearMiss = structuredClone(data);
  wrongNearMiss.forms[0].nearMisses.push(g("push origin x"));
  assert.match(checkSendForms(wrongNearMiss).join("\n"), /near miss/);
  const six = structuredClone(data);
  six.classes.pop();
  assert.match(checkSendForms(six).join("\n"), /not seven/);
});
