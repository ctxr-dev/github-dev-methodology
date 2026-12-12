import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { SKILL_DIR } from "../seams/lib/tmp.mjs";
import { guard } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-store.mjs";
import { checkSendForms } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-checks.mjs";
import { guardPatterns } from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/index.mjs";
import { CLIENTS, asked, sendOf } from "./lib/send-kit.mjs";

const real = (text, options = {}) => sendOf(text, { ...options, extra: { patterns: guardPatterns() } });

const UNLISTED = [
  "gh discussion create --repo o/r --category General --title x --body hi",
  "gh discussion comment 5 --repo o/r --body-file t.txt",
  "gh discussion edit 5 --body hi",
  "gh project item-create 1 --owner o --title x --body hi",
  "gh project item-edit --id 1 --field-id 2 --text hi",
  "gh project field-create 1 --owner o --name x --data-type TEXT",
  "gh label create x --description hi",
  "gh label edit x --description hi",
  "gh agent-task create hi",
  "gh agent-task create -F t.txt",
  "gh pr review 5 --approve --body hi",
  "gh workflow run ci.yml -f note=hi",
  "gh variable set NAME --body hi",
  "gh codespace create --display-name hi",
  "gh search issues hi",
  "gh copilot suggest hi",
  "gh -R o/r label create x",
  "FOO=1 gh label create x",
  "timeout 5 gh label create x",
  "gh nosuchverb hi",
  "gh pr nosuchverb hi",
];

const READ_ONLY = [
  "gh pr view 5",
  "gh pr list --state open",
  "gh pr checks 5",
  "gh pr diff 5",
  "gh issue list",
  "gh issue view 5 --json title",
  "gh repo view o/r",
  "gh repo clone o/r",
  "gh run watch 5",
  "gh run list",
  "gh label list",
  "gh release view v1",
  "gh discussion list",
  "gh project list --owner o",
  "gh auth status",
  "gh secret set NAME",
  "gh config get editor",
  "gh --version",
  "gh",
  "gh api repos/o/r/pulls/5",
  "gh pr ls",
  "ls -la",
  "echo gh label create",
  "foo label create x",
];

test("a gh call outside the read-only list is one send segment of the gh-unlisted row, on every client", async () => {
  for (const client of CLIENTS) {
    for (const text of UNLISTED) {
      const { requests } = await real(text, { client });
      assert.deepEqual(asked(requests.filter((request) => request.id === "gh-unlisted")), [{ class: "gh-text", id: "gh-unlisted" }], `${client.name}: ${text}`);
    }
  }
});

test("a read-only gh call, a gh api read and a program that is not gh are never scanned", async () => {
  for (const text of READ_ONLY) assert.deepEqual((await real(text)).requests, [], text);
});

test("a gh verb that already has its own send row is scanned once under that row", async () => {
  for (const [text, id] of [["gh pr comment 5 -b hi", "gh-pr-comment"], ["gh issue create -t x -b hi", "gh-issue-create"], ["gh release create v1 --notes hi", "gh-release-create"], ["gh gist create f.txt", "gh-gist-create"], ["gh issue close 7 -c hi", "gh-issue-close"], ["gh issue reopen 7 -c hi", "gh-issue-reopen"], ["gh pr close 7 -c hi", "gh-pr-close"], ["gh pr reopen 7 -c hi", "gh-pr-reopen"], ["gh pr merge 7 -sb hi", "gh-pr-merge"], ["gh pr merge 7 --auto -b hi", "gh-pr-merge-auto"]]) {
    assert.deepEqual(asked((await real(text)).requests), [{ class: "gh-text", id }], text);
  }
});

test("a call with two readings of one gh segment is scanned once", async () => {
  const { requests } = await real("gh -R o/r label create x --description hi");
  assert.equal(requests.filter((request) => request.id === "gh-unlisted").length, 1);
});

test("the read-only list names only commands that gh 2.104.0 has and never a verb that carries free text to GitHub", () => {
  const entries = guard().sendForms.ghReadOnly;
  const known = new Set(Object.keys(JSON.parse(readFileSync(join(SKILL_DIR, "assets/guard/gh-options.json"), "utf8")).commands));
  assert.ok(entries.length > 40);
  assert.equal(new Set(entries).size, entries.length);
  for (const entry of entries) assert.ok(known.has(entry), entry);
  const FREE_TEXT = ["pr comment", "pr create", "pr edit", "pr review", "pr merge", "pr close", "pr reopen", "pr revert", "issue comment", "issue create", "issue edit", "issue close", "issue reopen", "release create", "release edit", "release upload", "gist create", "gist edit", "discussion create", "discussion comment", "discussion edit", "label create", "label edit", "project create", "project edit", "project item-create", "project item-edit", "project field-create", "variable set", "workflow run", "agent-task create", "search", "copilot", "codespace create", "codespace edit", "codespace ssh", "codespace cp", "repo create", "repo edit", "repo fork", "repo rename", "extension exec", "extension install", "api"];
  for (const verb of FREE_TEXT) assert.ok(!entries.some((entry) => verb === entry || verb.startsWith(`${entry} `)), verb);
});

test("the data check refuses a missing, empty, padded or repeated read-only list", () => {
  const good = guard().sendForms;
  assert.deepEqual(checkSendForms(good), []);
  for (const ghReadOnly of [undefined, [], ["pr view", "pr view"], [" pr view"], ["pr view", 3], [""]]) assert.ok(checkSendForms({ ...good, ghReadOnly }).length > 0, JSON.stringify(ghReadOnly));
});
