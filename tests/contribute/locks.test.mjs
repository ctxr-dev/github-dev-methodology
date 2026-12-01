import assert from "node:assert/strict";
import { test } from "node:test";
import { createDecider } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-engine.mjs";
import * as deny from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-deny.mjs";
import * as lock from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-lock.mjs";
import { contextOf, withPermissions } from "../authority/lib/decide-kit.mjs";
import { CLIENTS } from "../authority/lib/send-kit.mjs";

const decide = createDecider([deny, lock]);
const SCRIPT = "/h/.claude/plugins/cache/calmer/calmer/2.0.0/skills/calmer/scripts/calmer.mjs";
const UPSTREAM = "ctxr-dev/calmer";
const CROSS_FORK = { kind: "pull-request", headBranch: "fix/x", headRepo: "alex/calmer", baseRepo: UPSTREAM, author: "alex", viewer: "alex", defaultBranch: "trunk", headSha: "abc1234def5678" };

const FORMS = {
  fork: `gh repo fork ${UPSTREAM} --clone=false --remote=false`,
  issue: `gh issue create -R ${UPSTREAM} --title x --body-file note.md`,
  pull: `gh pr create --repo ${UPSTREAM} --head alex:fix/x --title x --body y`,
  restFork: `gh api -X POST repos/${UPSTREAM}/forks`,
  restIssue: `gh api repos/${UPSTREAM}/issues -f title=x`,
};

const scopedEverywhere = () => contextOf({ permissions: withPermissions("scoped"), scopeFacts: () => CROSS_FORK });

test("the fork, the issue and the cross-fork pull request ask on Claude and OMP, whatever scoped says", async () => {
  for (const [name, text] of Object.entries(FORMS)) {
    for (const context of [contextOf(), scopedEverywhere(), contextOf({ client: "omp", cap: { hasUI: true } })]) {
      const result = await decide(text, context);
      assert.equal(result.decision, "ask", name);
    }
  }
});

test("a pull request from a fork asks under scoped because the head repository is not the base repository", async () => {
  const result = await decide(FORMS.pull, scopedEverywhere());
  assert.equal(result.decision, "ask");
  assert.equal(result.rule, "lock-pr-create");
});

test("the fork row and the issue row are the generic ask rows", async () => {
  assert.equal((await decide(FORMS.fork, contextOf())).rule, "ask-gh-repo-fork");
  assert.equal((await decide(FORMS.issue, contextOf())).rule, "ask-gh-issue-create");
});

test("Codex denies the three forms with the terminal instruction", async () => {
  for (const [name, text] of Object.entries(FORMS)) {
    const result = await decide(text, contextOf({ client: "codex" }));
    assert.equal(result.decision, "deny", name);
    assert.match(result.reason, /yourself in a terminal\.$/, name);
  }
});

test("a read of the upstream does not ask", async () => {
  for (const text of [`gh repo view ${UPSTREAM}`, `gh issue list -R ${UPSTREAM}`, `gh api repos/${UPSTREAM}/forks`, `gh pr view 7 -R ${UPSTREAM}`]) {
    const result = await decide(text, contextOf());
    assert.equal(result.decision, "allow", text);
  }
});

test("a leading CALMER_HOME, CALMER_SECRETS or CALMER_GUARD word in front of the apply form is denied on every client", async () => {
  for (const client of CLIENTS) {
    for (const word of ["CALMER_HOME=/tmp/x", "CALMER_SECRETS=off", "CALMER_GUARD=off"]) {
      const result = await decide(`${word} node ${SCRIPT} contribute send --apply 0123456789abcdef`, contextOf({ client: client.client, cap: client.cap }));
      assert.equal(result.decision, "deny", `${client.name} ${word}`);
      assert.ok(result.findings.some((entry) => entry.rule === "calmer-word"), `${client.name} ${word}`);
    }
  }
});

test("the apply form without a leading word is not denied by the word rule", async () => {
  const result = await decide(`node ${SCRIPT} contribute send --apply 0123456789abcdef`, contextOf());
  assert.equal(result.findings.some((entry) => entry.rule === "calmer-word"), false);
});

test("the preview forms of send and start are not the apply row", async () => {
  for (const text of [`node ${SCRIPT} contribute send`, `node ${SCRIPT} contribute send --issue-only`, `node ${SCRIPT} contribute start`, `node ${SCRIPT} contribute`]) {
    const result = await decide(text, contextOf());
    assert.equal(result.findings.some((entry) => entry.rule === "apply-contribute-send"), false, text);
  }
});
