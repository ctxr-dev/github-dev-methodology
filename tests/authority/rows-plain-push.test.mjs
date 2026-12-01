import assert from "node:assert/strict";
import { test } from "node:test";
import { createDecider } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-engine.mjs";
import { TERMINAL_LINE } from "../../plugins/calmer/skills/calmer/scripts/core/authority/reasons.mjs";
import * as deny from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-deny.mjs";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-deny-git.mjs";
import * as lock from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-lock.mjs";
import { contextOf, withPermissions } from "./lib/decide-kit.mjs";
import { CLIENTS, outboundOf } from "./lib/send-kit.mjs";
import { assertFrame, assertHits, assertMisses, hitBy, rulesOf } from "./rows-judge.mjs";

const ROW = "plain-push";
const SENTENCE = "plain-push: run a plain git push: a push with its own git settings cannot be checked.";
const decide = createDecider([deny, lock]);

const OPTION_FORMS = [
  "git push --repo=https://example.test/x.git",
  "git push --repo https://example.test/x.git origin feature",
  "git push --receive-pack=x",
  "git push --receive-pack x origin feature",
  "git push --exec=x",
  "git push --exec x origin feature",
  "git push --exe=x origin feature",
  "git push origin feature --repo=u",
  "git push --re=u origin feature",
  "git push --rec=x origin feature",
  "git -C ../x push --exec=x",
  "./g push --receive-pack=x",
  "bash -c 'git push --repo=u'",
  "sh -c 'cd x && git push --exec=u'",
];

const WORD_FORMS = [
  "GIT_SSH_COMMAND=x git push origin feature",
  "GIT_SSH=x git push",
  "GIT_PROXY_COMMAND=x git push origin feature",
  "GIT_EXEC_PATH=/tmp/x git push origin feature",
  "GIT_TRACE=1 git push origin feature",
  "GIT_ASKPASS=/tmp/a git push origin feature",
  "A=1 GIT_SSH_COMMAND=x git push origin feature",
  "env GIT_SSH_COMMAND=x git push origin feature",
  "GIT_SSH_COMMAND=x env git push origin feature",
  "GIT_SSH_COMMAND=x command git push origin feature",
  "GIT_SSH_COMMAND=x ./g push origin feature",
  "sh -c 'GIT_SSH_COMMAND=x git push origin feature'",
  "GIT_DIR=../x/.git git push",
];

const PLAIN = [
  "git push",
  "git push origin main",
  "git push -u origin feature",
  "git -C ../x push origin main",
  "git --no-pager push origin main",
  "git push --dry-run",
  "git push -o ci.skip origin feature",
  "git push --push-option=ci.skip origin feature",
  "git push --recurse-submodules=check origin feature",
  "git push --follow-tags",
  "git push --no-repo origin feature",
  "git push origin repo",
  "git push origin exec",
  "git push origin receive-pack:feature",
  "git fetch --repo=u",
  "git fetch --receive-pack=x",
  "git commit --exec=x -m y",
  "GIT_SSH_COMMAND=x git fetch origin",
  "GIT_TRACE=1 git status",
  "TZ=UTC git push origin feature",
  "GITHUB_TOKEN=x git push origin feature",
  "git_ssh_command=x git push origin feature",
  "GIT=x git push origin feature",
  "export GIT_SSH_COMMAND=x",
  "echo GIT_SSH_COMMAND=x git push origin feature",
  "echo git push --repo=u",
  "gh pr create --repo o/r",
];

test("plain-push: a push with its own remote program, repository or git word is denied", () => {
  assertHits(rows, ROW, "deny", [...OPTION_FORMS, ...WORD_FORMS]);
});

test("plain-push: a plain push and every other call pass", () => {
  assertMisses(rows, ROW, PLAIN);
});

test("plain-push: the interpreter text of a call is not read as a push", () => {
  assertMisses(rows, ROW, ["node -e 'require(\"child_process\").execSync(\"git push --repo=u\")'", "python3 -c 'import os; os.system(\"GIT_SSH_COMMAND=x git push\")'"]);
});

test("plain-push: the global options and settings words are denied earlier by their own rows, with the reason of the global-option rows", () => {
  const earlier = [
    ["git-option", "git -c remote.origin.pushurl=https://example.test/x.git push"],
    ["git-option", "git -c url.a.pushInsteadOf=b push"],
    ["git-option", "git --git-dir=../x/.git push"],
    ["git-option", "git --work-tree=../x push"],
    ["git-option", "git --namespace=n push"],
    ["git-env-word", "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=remote.origin.pushurl GIT_CONFIG_VALUE_0=u git push"],
    ["git-env-word", "GIT_DIR=../x/.git git push"],
  ];
  for (const [first, text] of earlier) assert.equal(rulesOf(rows, text)[0], first, text);
});

test("plain-push: the reason is the approved sentence and the terminal line, the same for every form, and names no part of the call", () => {
  const marker = "markerhost7f3a";
  const forms = [`git push --repo=https://${marker}.test/x.git`, `GIT_SSH_COMMAND=${marker} git push origin feature`, `git push --exec=${marker}`];
  for (const text of forms) {
    const hit = hitBy(rows, ROW, text);
    assertFrame(hit, TERMINAL_LINE, [marker, text]);
    assert.equal(hit.reason, `${SENTENCE} ${TERMINAL_LINE}`);
  }
});

test("plain-push: the row is final on every client under every authority value, in a repository that is not set up included", async () => {
  const configs = [
    ...["ask", "scoped", "never"].map((value) => ({ setUp: true, permissions: withPermissions(value) })),
    { setUp: false, permissions: {} },
    { setUp: false, permissions: withPermissions("never") },
  ];
  for (const client of CLIENTS) {
    for (const { setUp, permissions } of configs) {
      for (const text of [...OPTION_FORMS.slice(0, 5), ...WORD_FORMS.slice(0, 5)]) {
        const result = await decide(text, contextOf({ client: client.client, cap: client.cap, setUp, permissions }));
        assert.equal(result.decision, "deny", `${client.name} ${setUp} ${text}`);
        assert.equal(result.rule, ROW, `${client.name} ${text}`);
        assert.equal(result.reason, `${SENTENCE} ${TERMINAL_LINE}`, `${client.name} ${text}`);
      }
    }
  }
});

test("plain-push: the call is denied before the outbound scan reads anything", async () => {
  const outbound = outboundOf({ kind: "clean" });
  const result = await decide("git push --repo=https://example.test/x.git", contextOf({ outbound, config: { setUp: true, permissions: withPermissions("scoped") } }));
  assert.equal(result.decision, "deny");
  assert.deepEqual(outbound.requests, []);
});

test("plain-push: a plain push stays a lock and a send, and -C still decides the repository", async () => {
  for (const text of ["git push origin feature", "git -C ../x push origin main"]) {
    const result = await decide(text, contextOf({ gitFacts: () => ({ branch: "feat/x", defaultBranch: "main", leased: true, detached: false }) }));
    assert.equal(result.findings.some((entry) => entry.rule === ROW), false, text);
    assert.equal(result.decision, "ask", text);
  }
});

test("plain-push: a push that carries a settings word is reported by the settings-word rule first and by the plain-push rule second", async () => {
  const result = await decide("GIT_DIR=../x/.git git push", contextOf());
  assert.equal(result.rule, "git-env-word");
  assert.deepEqual(result.findings.map((entry) => entry.rule).filter((rule) => rule === "git-env-word" || rule === ROW), ["git-env-word", ROW]);
});
