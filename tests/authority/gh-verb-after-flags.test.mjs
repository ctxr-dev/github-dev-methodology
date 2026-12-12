import assert from "node:assert/strict";
import { test } from "node:test";
import { guardPatterns } from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/index.mjs";
import { CLIENTS, asked, ruleOf, sendOf } from "./lib/send-kit.mjs";

const extra = () => ({ patterns: guardPatterns() });
const sendsOf = async (text, client) => asked((await sendOf(text, { client, extra: extra() })).requests);

const SENDS = [
  { plain: "gh gist create t.txt", written: ["gh gist -d x create t.txt", "gh gist -d x create -p t.txt", "gh gist --desc x create t.txt", "GH gist -d x create t.txt", "/usr/bin/gh gist -d x create t.txt"] },
  { plain: "gh issue comment 5 -b hi", written: ["gh issue -b hi comment 5", "gh issue --body hi comment 5", "gh -b hi issue comment 5", "gh issue -R a/b comment 5 -b hi", "gh -R a/b issue comment 5 -b hi"] },
  { plain: "gh pr comment 5 -b hi", written: ["gh pr -b hi comment 5", "gh pr -R a/b -b hi comment 5"] },
  { plain: "gh release create v1 --notes hi", written: ["gh release --notes hi create v1", "gh release -R a/b create v1 --notes hi"] },
];

test("a send written with flags between the gh group and the verb is the same send segment as without them, on every client", async () => {
  for (const client of CLIENTS) {
    for (const { plain, written } of SENDS) {
      const expected = await sendsOf(plain, client);
      assert.equal(expected.length, 1, `${client.name}: ${plain}`);
      for (const text of written) assert.deepEqual(await sendsOf(text, client), expected, `${client.name}: ${text}`);
    }
  }
});

test("a merge written with flags between the group and the verb is a merge lock step", async () => {
  for (const text of ["gh pr merge 5 -d", "gh pr -s 5 merge", "gh pr -d 5 merge", "gh pr --squash 5 merge", "gh pr -R a/b -s 5 merge", "GH pr -s 5 merge", "/usr/bin/gh pr -d 5 merge"]) {
    const { result } = await sendOf(text, { locks: true, extra: extra() });
    assert.ok(ruleOf(result, "lock-merge"), text);
  }
});

test("gh repo create with push is a send segment of its own row and without push of the unlisted row, on every client", async () => {
  for (const client of CLIENTS) {
    assert.deepEqual(await sendsOf("gh repo create acme/x --public --source=. --push", client), [{ class: "gh-text", id: "gh-repo-create-push" }], client.name);
    assert.deepEqual(await sendsOf("gh repo new acme/x --source=. --push", client), [{ class: "gh-text", id: "gh-repo-create-push" }], client.name);
    assert.deepEqual(await sendsOf("gh repo create acme/x --public --source=.", client), [{ class: "gh-text", id: "gh-unlisted" }], client.name);
  }
});

test("a gh call that reads its verb after no flag is scanned as before, and a call of no listed class is scanned by no check", async () => {
  for (const client of CLIENTS) {
    for (const text of ["gh pr view 5", "gh pr list -s merged", "gh issue list -R a/b -s open", "gh pr checks 5 --watch", "gh gist list -L 5", "gh repo view acme/x", "gh api repos/o/r/pulls/5"]) {
      assert.deepEqual(await sendsOf(text, client), [], `${client.name}: ${text}`);
    }
  }
  const { result } = await sendOf("gh pr view 5 -s x", { locks: true, extra: extra() });
  assert.equal(ruleOf(result, "lock-merge"), undefined);
});
