import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { GATE_REASON } from "../../plugins/calmer/skills/calmer/scripts/core/authority/preview-gate.mjs";
import { buildQuestion } from "../../plugins/calmer/skills/calmer/scripts/core/authority/preview-question.mjs";
import { readStoredPreview, writePreview } from "../../plugins/calmer/skills/calmer/scripts/core/preview.mjs";
import { ALL_CLIENTS, AT_DECIDE, CLIENTS, SOLO, askReason, botPull, judge, mismatches, mismatchesPerAuthority, ownPull, reasonMismatches, rowMismatches, rulesOf, withPermissions } from "./lib/hardening-kit.mjs";
import { PREVIEW_HOME, PREVIEWS, applyCall, fileAtomic, gateOf, makePreview } from "./lib/preview-kit.mjs";

const NEVER = { ...SOLO, permissions: withPermissions("never") };
const ASK = { ...SOLO, permissions: withPermissions("ask") };
const CLAUDE = CLIENTS[0];
const SHA = "abc1234def5678";
const made = [];
after(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const V1_BYPASS = ["gh \"pr\" merge 5", "gh \\pr merge 5", "gh -R o/r pr merge 5", "gh -Ra/b pr merge 5", "gh api graphql -f query='mutation { mergePullRequest(input: {}) { clientMutationId } }'", "gh api graphql -f query='mutation { enablePullRequestAutoMerge(input: {}) { clientMutationId } }'", "gh api -X POST repos/o/r/merges -f base=main -f head=x"];

test(`C143: every v1 bypass form of a merge is judged as a merge, denied under never and asked under ask (${AT_DECIDE})`, async () => {
  assert.deepEqual(await mismatches(V1_BYPASS, "deny", NEVER), []);
  assert.deepEqual(await mismatches(V1_BYPASS, "ask", ASK), []);
  assert.deepEqual(await rowMismatches(V1_BYPASS.filter((call) => !/enablePullRequestAutoMerge/.test(call)), "lock-merge", "deny", { authorities: ["never"] }), []);
});

test("C143: a verb held in a variable is a grouped call under C103, a built verb or a variable command word under C159, and none is allowed under never or under ask", async () => {
  assert.deepEqual(await mismatches(["X=merge; gh pr $X 5", "gh pr $X 5"], "deny", NEVER), []);
  for (const client of ALL_CLIENTS) assert.notEqual((await judge("gh pr $X 5", { ...ASK, client })).decision, "allow", client.name);
  assert.equal((await judge("X=merge; gh pr $X 5", { ...NEVER, client: CLAUDE })).rule, "one-simple-command");
  assert.deepEqual(await mismatchesPerAuthority(["$X pr merge 5"], "ask", SOLO), []);
});

test("C143: an MCP merge tool is never allowed under any authority value, on every client", async () => {
  for (const value of ["ask", "scoped", "never"]) {
    for (const client of ALL_CLIENTS) {
      const result = await judge({ tool: "mcp", name: "mcp__github__merge_pull_request", fields: { pullNumber: 5 } }, { ...SOLO, permissions: withPermissions(value), client });
      assert.notEqual(result.decision, "allow", `${value} ${client.name}`);
    }
  }
});

const target = async (call, extra = {}) => {
  const asked = [];
  await judge(call, { ...SOLO, scopeFacts: (request) => (asked.push(request), ownPull()), ...extra, client: CLAUDE });
  return asked.map(({ repo, number, selector }) => ({ repo, number, selector }));
};

test("C144: the target of a merge is the repository that the command names, whatever its spelling", async () => {
  assert.deepEqual(await target("gh -Ra/b pr merge 5"), [{ repo: "a/b", number: 5, selector: null }]);
  assert.deepEqual(await target("GH_REPO=a/b gh pr merge 5"), [{ repo: "a/b", number: 5, selector: null }]);
  assert.deepEqual(await target("gh pr merge https://github.com/a/b/pull/5"), [{ repo: "a/b", number: 5, selector: null }]);
  assert.deepEqual(await target("gh pr merge 5 -R c/d"), [{ repo: "c/d", number: 5, selector: null }]);
  assert.deepEqual(await target("gh api -X PUT repos/e/f/pulls/9/merge"), [{ repo: "e/f", number: 9, selector: null }]);
});

test("C144: a number in a comment is not the target, and a command that names no repository leaves the choice to the session folder", async () => {
  assert.deepEqual(await target("gh pr merge 5 # see #6"), [{ repo: null, number: 5, selector: null }]);
  assert.deepEqual(await target("gh pr merge 5", { cwd: "/h/work/other-repo" }), [{ repo: null, number: 5, selector: null }]);
});

test("C144: a second merge in a chain is denied by the one-simple-command rule, and a missing config where Calmer is configured is ask, never allow", async () => {
  assert.deepEqual(await mismatchesPerAuthority(["gh pr merge 5 && gh pr merge 6"], "deny", SOLO), []);
  for (const config of [undefined, null]) {
    for (const client of ALL_CLIENTS) {
      const result = await judge("gh pr merge 5", { ...SOLO, client, config });
      assert.equal(result.decision, client.client === "codex" || client.name.includes("without") ? "deny" : "ask", `${client.name} ${config}`);
      assert.equal(result.rule, "lock-merge", client.name);
    }
  }
});

const scopedMerge = (pull) => judge(`gh pr merge 5 --match-head-commit ${SHA}`, { ...SOLO, scopeFacts: () => pull, client: CLAUDE });

test("C149: a scoped merge holds only for a login in the allowlist, and a login that only looks the same is out of scope", async () => {
  assert.equal((await scopedMerge(botPull())).decision, "allow");
  assert.equal((await scopedMerge(botPull({ author: "renovate[bot]" }))).decision, "allow");
  for (const author of ["dependabot-bot", "Dependabot", "dependabot", "dependabot[bot] ", "dependabot[bot]x", "app/dependabot", "alice"]) assert.equal((await scopedMerge(botPull({ author }))).decision, "ask", author);
});

test("C149: a scoped merge also needs a patch or minor update, the wait, a green check and the judged sha, so a human push to a bot branch cannot lift it", async () => {
  assert.equal((await scopedMerge(botPull({ update: "major" }))).decision, "ask");
  assert.equal((await scopedMerge(botPull({ waitMet: false }))).decision, "ask");
  assert.equal((await scopedMerge(botPull({ checksSucceeded: 0 }))).decision, "ask");
  assert.equal((await scopedMerge(botPull({ headSha: "ffff000" }))).decision, "ask");
  assert.equal((await scopedMerge({ kind: "issue" })).decision, "ask");
  assert.equal((await scopedMerge(null)).decision, "ask");
});

const READABLE_BUILT = ["gh pr me$@rge 5"];
const UNREADABLE_DENIED = ["git push -$@f origin feature", "git commit -$@n -m x", "git push origin feat*", "git push origin {a,b}", "git push origin \\main"];

test("C194: a word that the shell builds is judged by its verb: a built merge verb follows the merge lock, and a built flag, glob, brace or escape on a push or commit is denied", async () => {
  assert.deepEqual(await mismatches(READABLE_BUILT, "deny", NEVER), []);
  assert.deepEqual(await mismatches(READABLE_BUILT, "ask", ASK), []);
  assert.deepEqual(await mismatchesPerAuthority(UNREADABLE_DENIED, "deny", SOLO), []);
});

test("C194: a built word inside a review is denied on every client", async () => {
  assert.deepEqual(await mismatchesPerAuthority(["gh pr review 5 --appro$@ve"], "deny", SOLO), []);
});

test("C194: a plain operand, a quoted variable of a verb with no row and a format option pass, and the reason of an unreadable word names no part of the call", async () => {
  const open = { ...SOLO, protectedVerdict: undefined };
  assert.deepEqual(await mismatches(["gh pr view \"$N\"", "git log --format=%h"], "pass", open), []);
  assert.deepEqual(await rulesOf("git status $HOME", { ...SOLO, client: CLAUDE }).then((rules) => rules.filter((rule) => rule.startsWith("unreadable-word"))), []);
  const result = await judge("git push -$@f origin feature", { ...SOLO, client: CLAUDE });
  const reasons = result.findings.filter((entry) => entry.rule === "unreadable-word").map((entry) => entry.reason);
  assert.ok(reasons.length >= 1);
  for (const reason of reasons) assert.ok(!reason.includes("feature") && !reason.includes("$@"), reason);
});

const QUOTED_ROWS = ["git push \"$FL\" origin main", "git push origin \"$B\"", "git commit \"$O\" -m x"];

test("C211: a double-quoted variable on a verb with a row takes that row's decision under every authority value", async () => {
  assert.deepEqual(await mismatches(QUOTED_ROWS, "deny", NEVER), []);
  assert.deepEqual(await mismatches(QUOTED_ROWS, "ask", ASK), []);
  assert.deepEqual(await rowMismatches(["git push \"$FL\" origin main", "git push origin \"$B\""], "lock-push", "deny", { authorities: ["never"] }), []);
  assert.deepEqual(await rowMismatches(["git commit \"$O\" -m x"], "lock-commit", "deny", { authorities: ["never"] }), []);
});

test("C211: a double-quoted variable on a review takes the decision of the review row", async () => {
  assert.deepEqual(await mismatches(["gh pr review 5 \"$F\""], "deny", NEVER), []);
  assert.deepEqual(await mismatches(["gh pr review 5 \"$F\""], "ask", ASK), []);
});

test("C211: a double-quoted variable in the verb position of gh pr is an unreadable verb that may be a merge", async () => {
  assert.deepEqual(await mismatches(["gh pr \"$M\" 5"], "deny", NEVER), []);
  assert.deepEqual(await mismatches(["gh pr \"$M\" 5"], "ask", ASK), []);
});

test("C211: a double-quoted variable on a verb with no row passes", async () => {
  assert.deepEqual(await mismatchesPerAuthority(["gh pr view \"$N\"", "git status \"$D\"", "git log \"$R\""], "pass", { ...SOLO, protectedVerdict: undefined }), []);
});

test("C196: administration in a repository that is not set up asks as in one that is set up", async () => {
  const call = "gh api -X PUT repos/o/r/rulesets/7 -f name=x";
  for (const setUp of [true, false]) {
    for (const client of ALL_CLIENTS) {
      const result = await judge(call, { ...SOLO, setUp, permissions: setUp ? SOLO.permissions : {}, client });
      assert.equal(result.decision, client.client === "codex" || client.name.includes("without") ? "deny" : "ask", `${setUp} ${client.name}`);
    }
  }
});

const OUTSIDE = ["gh pr checkout 42", "git fetch origin refs/pull/42/head", "git fetch origin pull/42/head", "git checkout FETCH_HEAD", "git switch FETCH_HEAD", "git worktree add ../x FETCH_HEAD"];

test("C180: outside code in a repository that holds openspec/pin.json asks with the fixed reason, and a fetch of main and the same commands in another repository are judged as before", async () => {
  assert.deepEqual(await mismatchesPerAuthority(OUTSIDE, "ask", SOLO), []);
  assert.deepEqual(await reasonMismatches(OUTSIDE, () => askReason("outside-code"), SOLO, CLIENTS.filter((client) => client.name !== "codex")), []);
  assert.deepEqual(await mismatches(OUTSIDE, "pass", { ...SOLO, calmerRepo: false, markers: [] }), []);
  assert.deepEqual(await mismatches(["git fetch origin main", "gh pr view 42"], "pass", SOLO), []);
});

const VERBS_OUTSIDE = ["git apply /tmp/p", "git -C . apply /tmp/p", "git checkout-index -a", "git read-tree HEAD", "./g apply /tmp/p"];

test("C199: a git verb outside the known list asks in a repository that holds openspec/pin.json, with the reason of the outside-code row", async () => {
  assert.deepEqual(await mismatchesPerAuthority(VERBS_OUTSIDE, "ask", SOLO), []);
  assert.deepEqual(await reasonMismatches(VERBS_OUTSIDE, () => askReason("outside-code"), SOLO, CLIENTS.filter((client) => client.name !== "codex")), []);
  assert.deepEqual(await mismatches(["git status", "git log", "git diff"], "pass", SOLO), []);
  assert.deepEqual(await mismatches(VERBS_OUTSIDE, "pass", { ...SOLO, calmerRepo: false, markers: [] }), []);
});

test("C199: a stored alias is read with the -C folder of the call and an alias that expands to apply asks like git apply", async () => {
  const folders = [];
  const readGitAliases = (dirs) => (folders.push(dirs), dirs.join() === "../x" ? "alias.ap status\n" : "alias.ap apply\n");
  const ports = { readGitAliases, readGhAliases: () => "", readScript: () => ({ kind: "unreadable" }) };
  assert.deepEqual(await mismatches(["git -C ../x ap /tmp/p"], "pass", { ...SOLO, ports }), []);
  assert.deepEqual(await mismatches(["git ap /tmp/p"], "ask", { ...SOLO, ports }), []);
  assert.deepEqual([...new Set(folders.map((dirs) => dirs.join()))].sort(), ["", "../x"]);
});

const configChange = () => makePreview("config-change", {}, { touches: [{ type: "config", ref: "permissions.merge", from: "ask", to: "scoped" }, { type: "config", ref: "permissions.push", from: "ask", to: "allow" }] });

test("C215: the ask of a change that raises two keys shows both with their old and new values, built from the stored file", async () => {
  const preview = await configChange();
  const call = applyCall("config-change", preview.id);
  for (const client of CLIENTS) {
    const result = await judge(call, { ...SOLO, client, previewGate: gateOf(preview) });
    assert.equal(result.decision, client.client === "codex" ? "deny" : "ask", client.name);
    assert.equal(result.rule, "apply-config-change", client.name);
    if (client.client !== "codex") assert.ok(result.reason.startsWith("Change these settings? permissions.merge: ask → scoped; permissions.push: ask → allow Preview "), result.reason);
    assert.equal(result.findings[0].authorityChange, true, client.name);
  }
});

test("C215: a preview whose from or to was edited after it was written is refused on every client", async () => {
  const preview = await configChange();
  for (const key of ["from", "to"]) {
    const edited = structuredClone(preview);
    edited.touches[0][key] = "never";
    for (const client of ALL_CLIENTS) {
      const result = await judge(applyCall("config-change", edited.id), { ...SOLO, client, previewGate: gateOf(edited) });
      assert.deepEqual([result.decision, result.rule], ["deny", "preview-gate"], `${key} ${client.name}`);
      assert.ok(result.reason.includes(GATE_REASON), `${key} ${client.name}`);
    }
  }
});

test("C215: the ask of a cleanup lists each path and each branch that its preview removes", async () => {
  const preview = await makePreview("cleanup", { branches: ["fix/1", "fix/2"] });
  const result = await judge(applyCall("cleanup", preview.id), { ...SOLO, client: CLAUDE, previewGate: gateOf(preview) });
  assert.equal(result.decision, "ask");
  assert.ok(result.reason.startsWith(`Remove these? ${PREVIEW_HOME}/worktrees/github.com/o/r/fix/1; fix/1; fix/2 Preview ${preview.id}`), result.reason);
});

test("C215: a change too long for the ask limit is denied on every client with the reason that names the stored path", async () => {
  for (const kind of ["pr-round", "contribute-send", "cleanup", "config-change"]) {
    const preview = PREVIEWS[kind];
    for (const client of ALL_CLIENTS) {
      const result = await judge(applyCall(kind, preview.id), { ...SOLO, client, previewGate: gateOf(preview, {}, { textMax: 10 }) });
      assert.deepEqual([result.decision, result.rule], ["deny", "preview-too-long"], `${kind} ${client.name}`);
      assert.ok(result.reason.includes(`previews/${preview.id}.json in your Calmer home`), `${kind} ${client.name}`);
    }
  }
});

test("C206: the stored preview path of the too-long deny holds a file with the preview text that the question would have shown", async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "calmer-c206-")));
  made.push(home);
  const atomic = fileAtomic();
  for (const kind of ["pr-round", "contribute-send"]) {
    const preview = PREVIEWS[kind];
    await writePreview({ atomic, home, preview });
    const path = join(home, "previews", `${preview.id}.json`);
    const stored = JSON.parse(readFileSync(path, "utf8"));
    assert.deepEqual(stored, preview);
    assert.deepEqual(readStoredPreview({ atomic, home, id: preview.id }), preview);
    const question = buildQuestion(stored);
    for (const part of question.parts) assert.ok(JSON.stringify(stored).includes(JSON.stringify(part).slice(1, -1)), `${kind}: ${part}`);
    const result = await judge(applyCall(kind, preview.id), { ...SOLO, client: CLAUDE, previewGate: gateOf(stored, {}, { textMax: 10 }) });
    assert.ok(result.reason.includes(`previews/${preview.id}.json`), kind);
  }
});
