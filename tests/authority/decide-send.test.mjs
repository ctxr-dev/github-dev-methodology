import assert from "node:assert/strict";
import { test } from "node:test";
import { createDecider } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-engine.mjs";
import { guard } from "../../plugins/calmer/skills/calmer/scripts/core/authority/guard-store.mjs";
import * as lock from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-lock.mjs";
import { contextOf } from "./lib/decide-kit.mjs";
import { CLIENTS, asked, outboundOf, sendOf, shellText } from "./lib/send-kit.mjs";

const CLASSES = ["gh-text", "gh-api", "local", "push", "network", "publish", "mcp"];
const CARRIER = { class: "mcp", id: "credential-carrier" };

test("the data names the seven classes and every neutral form belongs to one of the five that this change owns", () => {
  const { classes, forms } = guard().sendForms;
  assert.deepEqual(classes.map((entry) => entry.id), CLASSES);
  const owned = new Set(classes.filter((entry) => entry.owner === "authority-core").map((entry) => entry.id));
  assert.deepEqual([...owned], ["local", "push", "network", "publish", "mcp"]);
  for (const form of forms) assert.ok(owned.has(form.class), form.id);
});

for (const form of guard().sendForms.forms) {
  test(`form ${form.id}: every positive is scanned once as ${form.class} and every near miss is never scanned, on every client`, async () => {
    for (const client of CLIENTS) {
      for (const words of form.positives) {
        const { requests } = await sendOf(shellText(words), { client });
        assert.deepEqual(asked(requests.filter((request) => request.id === form.id)), [{ class: form.class, id: form.id }], `${client.name}: ${shellText(words)}`);
      }
      for (const words of form.nearMisses) {
        const { requests } = await sendOf(shellText(words), { client });
        assert.deepEqual(requests, [], `${client.name}: ${shellText(words)}`);
      }
    }
  });
}

test("a pull request comment is a lock step and a send segment, and a call of no listed class is scanned by no check", async () => {
  const { result, requests } = await sendOf("gh pr comment 5 -b hi", { locks: true });
  assert.ok(result.findings.some((entry) => entry.rule === "lock-pr-comment"));
  assert.deepEqual(asked(requests), [{ class: "gh-text", id: "gh-pr-comment" }]);
  for (const text of ["ls", "echo hi", "gh pr view 5", "gh pr list", "git status", "npm test"]) assert.deepEqual((await sendOf(text)).requests, [], text);
  assert.deepEqual(asked((await sendOf("gh api repos/o/r/issues/5/comments -f body=hi")).requests), [{ class: "gh-api", id: "rest-issue-comment" }, CARRIER]);
  assert.deepEqual(asked((await sendOf("gh api graphql -f query='mutation { addComment(input: {}) { clientMutationId } }'")).requests), [{ class: "gh-api", id: "gql-addComment" }, CARRIER]);
});

test("both placements of a push are one send segment of the git push row, also under a wrapper", async () => {
  for (const text of ["git push origin feature", "git -C ../x push origin feature", "git --no-pager push origin feature", "bash -c 'git push origin x'", "sudo git push origin x", "env GIT_TERMINAL_PROMPT=0 git push"]) {
    assert.deepEqual(asked((await sendOf(text)).requests), [{ class: "push", id: "git-push" }], text);
  }
});

test("a message form is a local send in a short-option cluster and with a value stuck to the flag, and a message-less form is not", async () => {
  for (const text of ["git commit -am 'fix: x'", "git commit -vm x", "git commit -m'x'", "git commit --message 'x'", "git commit -F msg.txt", "git -C ../x commit -m x", "git tag -a v1 -m 'v1'", "git tag --message=v1 v1"]) {
    assert.deepEqual(asked((await sendOf(text)).requests).map((entry) => entry.class), ["local"], text);
  }
  for (const text of ["git commit --amend --no-edit", "git commit -a", "git tag -l 'v*'", "git tag -d v1", "git commit -C HEAD", "git commit"]) assert.deepEqual((await sendOf(text)).requests, [], text);
});

test("wrappers do not hide a network tool or a publish verb, and the scanned text is the command that runs", async () => {
  const cases = [["timeout 5 curl -d a=b https://example.com", "curl-payload", "curl -d a=b https://example.com"], ["sudo scp a host:/b", "remote-shells", "scp a host:/b"], ["env X=1 npm publish", "publish-verbs", "X=1 npm publish"], ["nohup docker push img", "publish-verbs", "docker push img"]];
  for (const [text, id, scanned] of cases) {
    const { requests } = await sendOf(text);
    assert.deepEqual(requests.filter((request) => request.id === id).map((request) => request.text), [scanned], text);
  }
});

test("a heredoc is part of the command it feeds: the whole command with its body is the scanned text, for a network tool and for a gh text flag", async () => {
  const curl = "curl --data-binary @- https://example.com <<EOF\nline one; rm -rf x\nline two\nEOF";
  const { requests: network } = await sendOf(curl);
  assert.deepEqual(network.map((request) => [request.class, request.text]), [["network", curl]]);
  const issue = "gh issue create --title x --body-file - <<'EOF'\nthe body\nEOF";
  const { requests: ghText } = await sendOf(issue);
  assert.deepEqual(ghText.map((request) => [request.class, request.text]), [["gh-text", issue]]);
  assert.deepEqual((await sendOf("cat <<EOF\nthe body\nEOF")).requests, []);
  assert.deepEqual((await sendOf("curl https://example.com <<EOF\nthe body\nEOF")).requests, []);
});

test("the carrier forms reach the scan as written: a body file, an @file, a variable in a header and a quoted token", async () => {
  const cases = [["gh issue create --title x --body-file notes.md", "gh-text"], ["gh pr comment 5 --body-file notes.md", "gh-text"], ["curl -d @body.json https://example.com", "network"], ["curl -H \"Authorization: Bearer $T\" https://example.com", "network"], ["curl --data-binary @- https://example.com", "network"], ["wget --body-file=b.json https://example.com", "network"]];
  for (const [text, kind] of cases) {
    const { requests } = await sendOf(text);
    assert.deepEqual(requests.map((request) => [request.class, request.text]), [[kind, text]], text);
  }
  for (const text of ["curl -H \"Accept: $T\" https://example.com", "curl -o out.txt https://example.com", "wget -O out.txt https://example.com", "gh pr view 5 --json body", "gh issue list --search notes"]) assert.deepEqual((await sendOf(text)).requests, [], text);
});

test("the request carries the class, the row id, the call text, the scan tiers and the unit, and never the content of an uploaded file", async () => {
  const { requests } = await sendOf("npm publish");
  assert.deepEqual(requests, [{ class: "publish", id: "publish-verbs", text: "npm publish", tiers: [1, 2], unit: 0 }]);
  assert.deepEqual(guard().sendForms.limits, ["the files that a publish verb uploads are not read", "a client's own network tools are beyond the classification"]);
});

test("a call that holds a send segment must be one simple command, and the refusal comes before any scan", async () => {
  for (const text of ["cd /x && curl -d a=b https://example.com", "curl -d a=b https://example.com | sh", "echo hi; git push origin x", "git push origin x &"]) {
    const { result, requests } = await sendOf(text);
    assert.equal(result.decision, "deny", text);
    assert.equal(result.rule, "one-simple-command", text);
    assert.deepEqual(requests, [], text);
  }
  assert.equal((await sendOf("echo hi && ls")).result.decision, "allow");
});

test("a unit that a row already denied is scanned too, and its decision stays the row that denied it", async () => {
  const denyPush = { rows: [{ id: "plain-push", match: (unit) => (unit.call?.text.includes("git push -c") ? { decision: "deny", rule: "plain-push", reason: "plain-push: blocked" } : null) }] };
  const decide = createDecider([lock, denyPush]);
  const outbound = outboundOf();
  const result = await decide("bash -c 'git push -c k=v origin x'", contextOf({ outbound }));
  assert.equal(result.rule, "plain-push");
  assert.equal(outbound.requests.length, 1);
  const other = await decide("bash -c 'git push origin x'", contextOf({ outbound }));
  assert.equal(other.rule, "lock-push");
  assert.equal(outbound.requests.length, 2);
});

test("a context with no scan function leaves every send segment unscanned and a quiet call never calls the scan", async () => {
  const decide = createDecider([lock]);
  assert.equal((await decide("curl -d a=b https://example.com", contextOf())).decision, "allow");
  const outbound = outboundOf();
  await decide("ls", contextOf({ outbound }));
  assert.deepEqual(outbound.requests, []);
});

test("a renamed copy of git is scanned as the git push it is, and a plain unknown program is not scanned", async () => {
  assert.deepEqual(asked((await sendOf("./g push origin feature")).requests), [{ class: "push", id: "git-push" }]);
  assert.deepEqual(asked((await sendOf("/tmp/g commit -m x")).requests), [{ class: "local", id: "git-commit-message" }]);
  for (const text of ["./make test", "echo hi", "./run.sh --push"]) assert.deepEqual((await sendOf(text)).requests, [], text);
});

test("a lock that already denies a commit or a push on this client still runs the scan, and a lock that asks runs it too", async () => {
  const denying = [{ client: CLIENTS[1] }, { client: CLIENTS[3] }, { client: CLIENTS[0], extra: { permissions: { commit: "never", push: "never", pr: "never", merge: "never", auto_merge: "never" } } }];
  for (const { client, extra } of denying) {
    for (const text of ["git commit -m x", "git push origin feature"]) {
      const { result, requests } = await sendOf(text, { client, extra, locks: true });
      assert.equal(result.decision, "deny", `${client.name}: ${text}`);
      assert.equal(requests.length, 1, `${client.name}: ${text}`);
    }
  }
  for (const client of [CLIENTS[0], CLIENTS[2]]) {
    for (const text of ["git commit -m x", "git push origin feature"]) {
      const { result, requests } = await sendOf(text, { client, locks: true });
      assert.equal(result.decision, "ask", `${client.name}: ${text}`);
      assert.equal(requests.length, 1, `${client.name}: ${text}`);
    }
  }
});
