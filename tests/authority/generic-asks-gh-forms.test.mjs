import assert from "node:assert/strict";
import { test } from "node:test";
import { decide } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { gitPatterns } from "../../plugins/calmer/skills/calmer/scripts/core/authority/patterns-git.mjs";
import { contextOf, withPermissions } from "./lib/decide-kit.mjs";

const FORMS = [
  { id: "ask-gh-autolink", paths: ["repo autolink create","repo autolink delete"], calls: ["gh repo autolink create FOO- https://x/<num> -R o/r", "gh repo autolink new FOO- https://x/<num>", "gh repo autolink delete 1 -R o/r"], misses: ["gh repo autolink list -R o/r", "gh repo autolink view 1"] },
  { id: "ask-gh-workflow-toggle", paths: ["workflow enable","workflow disable"], calls: ["gh workflow enable ci.yml", "gh workflow disable ci.yml -R o/r"], misses: ["gh workflow list", "gh workflow view ci.yml"] },
  { id: "ask-gh-ssh-key", paths: ["ssh-key add","ssh-key delete"], calls: ["gh ssh-key add k.pub", "gh ssh-key delete 12 --yes"], misses: ["gh ssh-key list"] },
  { id: "ask-gh-gpg-key", paths: ["gpg-key add","gpg-key delete"], calls: ["gh gpg-key add k.asc", "gh gpg-key delete ABCD --yes"], misses: ["gh gpg-key list"] },
  { id: "ask-gh-auth-account", paths: ["auth refresh","auth switch","auth logout"], calls: ["gh auth refresh -s admin:org", "gh auth switch", "gh auth logout --hostname github.com"], misses: ["gh auth status", "gh auth setup-git"] },
  { id: "ask-gh-run-change", paths: ["run cancel","run delete"], calls: ["gh run cancel 1", "gh run delete 1 -R o/r"], misses: ["gh run list", "gh run view 1", "gh run watch 1", "gh run download 1"] },
  { id: "ask-gh-cache-delete", paths: ["cache delete"], calls: ["gh cache delete --all", "gh cache delete 7 -R o/r"], misses: ["gh cache list"] },
  { id: "ask-gh-label-delete", paths: ["label delete"], calls: ["gh label delete x --yes", "gh label delete x -R o/r"], misses: ["gh label list"] },
  { id: "ask-gh-project-delete", paths: ["project delete"], calls: ["gh project delete 1 --owner o"], misses: ["gh project list", "gh project view 1"] },
  { id: "ask-gh-repo-create", paths: ["repo create"], calls: ["gh repo create x --private", "gh repo new x"], misses: ["gh repo view o/r", "gh repo list o"] },
  { id: "ask-gh-gist-delete", paths: ["gist delete"], calls: ["gh gist delete abc123"], misses: ["gh gist list", "gh gist view abc123"] },
  { id: "ask-gh-issue-transfer", paths: ["issue transfer"], calls: ["gh issue transfer 7 ctxr-dev/calmer", "gh issue transfer 7 o/r -R x/y"], misses: ["gh issue list", "gh issue view 7", "gh issue lock 7"] },
];

const AUTHORITIES = ["never", "ask", "scoped", "autonomous"];
const contexts = () => AUTHORITIES.map((value) => ({ value, context: contextOf({ permissions: withPermissions(value) }) }));

test("every gh write form of the finding asks under every authority and names its own row", async () => {
  const failures = [];
  for (const { id, calls } of FORMS) {
    for (const call of calls) {
      for (const { value, context } of contexts()) {
        const result = await decide(call, context);
        if (result.decision !== "ask" || result.rule !== id) failures.push(`${value}: ${call} -> ${result.decision} ${result.rule}`);
      }
    }
  }
  assert.deepEqual(failures, []);
});

test("the read forms next to each write form do not ask", async () => {
  const failures = [];
  for (const { misses } of FORMS) {
    for (const call of misses) {
      const result = await decide(call, contextOf());
      if (result.decision !== "allow") failures.push(`${call} -> ${result.decision} ${result.rule}`);
    }
  }
  assert.deepEqual(failures, []);
});

test("each form still asks when a global option sits between the program and the verb", async () => {
  for (const call of ["gh -R o/r run cancel 1", "gh --repo o/r workflow disable ci.yml"]) assert.equal((await decide(call, contextOf())).decision, "ask", call);
});

test("the data rows carry the same paths with pairs, positives and near misses", () => {
  const rows = new Map(gitPatterns().asks.map((entry) => [entry.id, entry]));
  for (const { id, paths, misses } of FORMS) {
    const entry = rows.get(id);
    assert.ok(entry, id);
    assert.deepEqual([...entry.paths].sort(), [...paths].sort(), id);
    assert.ok(entry.pairs.length >= 1 && entry.pairs.every((pair) => pair[0] === "gh"), id);
    assert.ok(entry.positives.length >= paths.length, id);
    assert.ok(entry.nearMisses.length >= 1, id);
    for (const call of misses) assert.equal(entry.paths.some((path) => call.startsWith(`gh ${path}`)), false, call);
  }
});
