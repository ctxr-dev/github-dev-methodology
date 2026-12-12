import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createMasker } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { decideOutbound } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/outbound.mjs";
import { readCopy } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { createUpstreamTextCheck, repoFlagValue, targetsOf } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/upstream-text.mjs";
import { DATA_DIR, tempDir } from "../secrets/controls/helpers.mjs";

const UPSTREAM = "ctxr-dev/calmer";
const PRIVATE_NAME = "acme-secret-repo";
const STOP = "private-strings: a repository name in the text";
const CLIENT_NAMES = ["claude", "codex", "omp"];
const texts = readCopy(DATA_DIR);
const masker = createMasker({ dataDir: DATA_DIR, env: {}, requireManifest: false, minRules: 0 });
const judge = (text) => (text.includes(PRIVATE_NAME) ? STOP : null);

function guard({ record = true, cwd = "alex/own-project" } = {}) {
  return createUpstreamTextCheck({ hasRecord: () => record, judge, upstreamSlug: UPSTREAM, cwdSlug: () => cwd });
}

const decide = (command, { dir, extra = guard(), client = "claude" } = {}) => decideOutbound({ client, call: { kind: "bash", command }, masker, texts, cwd: dir, extraCheck: extra });

function noteIn(dir, name, body) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), body);
}

test("a raw comment with a private name to the upstream is denied on every client with the stop text", async () => {
  for (const client of CLIENT_NAMES) {
    const result = await decide(`gh issue comment 7 -R ${UPSTREAM} -b "see ${PRIVATE_NAME}"`, { client });
    assert.equal(result.decision, "deny", client);
    assert.equal(result.reason, STOP);
  }
});

test("a body file, an @file value and a heredoc to the upstream are denied", async () => {
  const dir = tempDir("ct-upstream-text");
  noteIn(dir, "note.md", `a note about ${PRIVATE_NAME}`);
  noteIn(dir, "q.graphql", `mutation { addComment(input: {subjectId: "I_kwDOA", body: "${PRIVATE_NAME}"}) { clientMutationId } }`);
  const forms = [
    `gh pr comment 7 -R ${UPSTREAM} -F note.md`,
    `gh pr comment 7 -R ${UPSTREAM} --body-file note.md`,
    `gh api repos/${UPSTREAM}/issues/7/comments -F body=@note.md`,
    "gh api graphql -F query=@q.graphql",
  ];
  for (const command of forms) {
    const result = await decide(command, { dir });
    assert.equal(result.decision, "deny", command);
    assert.equal(result.reason, STOP, command);
  }
});

test("a heredoc to the upstream is never allowed, because the secrets scan cannot read stdin", async () => {
  const result = await decide(`gh pr comment 7 -R ${UPSTREAM} --body-file - <<'EOF'\nsee ${PRIVATE_NAME}\nEOF`);
  assert.notEqual(result.decision, "allow");
});

test("a text to the upstream without a private name is allowed", async () => {
  assert.equal((await decide(`gh issue comment 7 -R ${UPSTREAM} -b "the fix is in"`)).decision, "allow");
});

test("with no record the check does not stop a text", async () => {
  const result = await decide(`gh issue comment 7 -R ${UPSTREAM} -b "see ${PRIVATE_NAME}"`, { extra: guard({ record: false }) });
  assert.equal(result.decision, "allow");
});

test("a text to another repository of the user is not checked, even with a record", async () => {
  const commands = [
    `gh issue comment 7 -R alex/own-project -b "see ${PRIVATE_NAME}"`,
    `gh pr comment 7 --repo=alex/own-project -b "see ${PRIVATE_NAME}"`,
    `gh api repos/alex/own-project/issues/7/comments -f body="${PRIVATE_NAME}"`,
  ];
  for (const command of commands) assert.equal((await decide(command)).decision, "allow", command);
});

test("the target is read from -R, --repo, --repo=, a URL, a REST path and GH_REPO", () => {
  const read = (words, env = {}) => targetsOf({ words, env });
  assert.deepEqual(read(["gh", "issue", "comment", "7", "-R", UPSTREAM]), [UPSTREAM]);
  assert.deepEqual(read(["gh", "issue", "comment", "7", "--repo", "CTXR-dev/Calmer"]), [UPSTREAM]);
  assert.deepEqual(read(["gh", "issue", "comment", "7", `--repo=${UPSTREAM}`]), [UPSTREAM]);
  assert.deepEqual(read(["gh", "issue", "comment", `https://github.com/${UPSTREAM}/issues/7`]), [UPSTREAM]);
  assert.deepEqual(read(["gh", "api", `/repos/${UPSTREAM}/issues/7/comments`]), [UPSTREAM]);
  assert.deepEqual(read(["gh", "issue", "comment", "7"], { GH_REPO: UPSTREAM }), [UPSTREAM]);
  assert.deepEqual(read(["gh", "issue", "comment", "7", `GH_REPO=${UPSTREAM}`]), [UPSTREAM]);
});

test("an unmappable target counts as the upstream while a record exists", async () => {
  const commands = [
    `gh api repositories/1234/issues/7/comments -f body="${PRIVATE_NAME}"`,
    `gh api graphql -f query='mutation { addComment(input: {subjectId: "I_kwDOA", body: "${PRIVATE_NAME}"}) { clientMutationId } }'`,
  ];
  for (const command of commands) {
    const result = await decide(command);
    assert.equal(result.decision, "deny", command);
    assert.equal(result.reason, STOP);
  }
});

test("a call that names no target is decided by the remotes of the working directory", async () => {
  const command = `gh issue comment 7 -b "see ${PRIVATE_NAME}"`;
  assert.equal((await decide(command, { extra: guard({ cwd: UPSTREAM }) })).decision, "deny");
  assert.equal((await decide(command, { extra: guard({ cwd: "alex/own-project" }) })).decision, "allow");
  assert.equal((await decide(command, { extra: guard({ cwd: null }) })).decision, "deny");
});

test("a commit in the user's own repository is not an upstream text", async () => {
  assert.equal((await decide(`git commit -m "${PRIVATE_NAME}"`, { extra: guard({ cwd: UPSTREAM }) })).decision, "allow");
});

test("an MCP write tool with owner and repo of the upstream is checked, and another repository is not", async () => {
  const check = guard();
  const run = (input) => check({ text: PRIVATE_NAME, words: ["mcp"], env: {}, call: { kind: "mcp", input } });
  assert.deepEqual(await run({ owner: "ctxr-dev", repo: "calmer", body: PRIVATE_NAME }), { denied: true, reason: STOP });
  assert.equal(await run({ owner: "alex", repo: "own-project", body: PRIVATE_NAME }), null);
  assert.deepEqual(await run({ body: PRIVATE_NAME }), { denied: true, reason: STOP });
});

test("an attached -R value names the target, with or without an equals sign", () => {
  const read = (words) => targetsOf({ words, env: {} });
  assert.deepEqual(read(["gh", "issue", "comment", "7", `-R${UPSTREAM}`]), [UPSTREAM]);
  assert.deepEqual(read(["gh", "issue", "comment", "7", `-R=${UPSTREAM}`]), [UPSTREAM]);
  assert.deepEqual(read(["gh", "issue", "comment", "7", "-Ralex/own-project"]), ["alex/own-project"]);
});

test("a raw comment with an attached -R of the upstream is denied from an own-repository working directory", async () => {
  const result = await decide(`gh issue comment 7 -R${UPSTREAM} -b "see ${PRIVATE_NAME}"`, { extra: guard({ cwd: "alex/own-project" }) });
  assert.equal(result.decision, "deny");
  assert.equal(result.reason, STOP);
});

test("repoFlagValue reads the value of every spelling of the repository flag and nothing else", () => {
  assert.equal(repoFlagValue(["gh", "-R", "a/b"], 1), "a/b");
  assert.equal(repoFlagValue(["gh", "--repo", "a/b"], 1), "a/b");
  assert.equal(repoFlagValue(["gh", "--repo=a/b"], 1), "a/b");
  assert.equal(repoFlagValue(["gh", "-R=a/b"], 1), "a/b");
  assert.equal(repoFlagValue(["gh", "-Ra/b"], 1), "a/b");
  assert.equal(repoFlagValue(["gh", "-R"], 1), "");
  assert.equal(repoFlagValue(["gh", "--body", "a/b"], 1), null);
  assert.equal(repoFlagValue(["gh", "a/b"], 1), null);
});

test("a target that is a placeholder or a variable cannot be mapped, so the text counts as the upstream", async () => {
  const commands = [
    `gh api 'repos/{owner}/{repo}/issues/7/comments' -f body="${PRIVATE_NAME}"`,
    `gh api repos/$UPSTREAM_REPO/issues/7/comments -f body="${PRIVATE_NAME}"`,
    `gh api repos/\${OWNER}/\${REPO}/issues/7/comments -f body="${PRIVATE_NAME}"`,
    `curl -X POST https://api.github.com/repos/$OWNER/$REPO/issues/7/comments -d "${PRIVATE_NAME}"`,
  ];
  for (const command of commands) {
    const result = await decide(command, { extra: guard({ cwd: "alex/own-project" }) });
    assert.equal(result.decision, "deny", command);
    assert.equal(result.reason, STOP, command);
  }
});

test("targetsOf maps only a real owner and repository", () => {
  const read = (words) => targetsOf({ words, env: {} });
  assert.deepEqual(read(["gh", "api", "repos/{owner}/{repo}/issues/7"]), [null]);
  assert.deepEqual(read(["gh", "api", "repos/$UP/issues/7"]), [null]);
  assert.deepEqual(read(["gh", "issue", "comment", "7", "-R", "$TARGET"]), []);
});

test("a GitHub API address that is not a repos path cannot be mapped, so the text counts as the upstream", async () => {
  const commands = [
    `curl -X POST https://api.github.com/repositories/1234/issues/7/comments -d "${PRIVATE_NAME}"`,
    `curl -X POST https://api.github.com/user/repos -d "${PRIVATE_NAME}"`,
    `curl -X POST https://api.github.com/orgs/acme/repos -d "${PRIVATE_NAME}"`,
    `curl -X POST https://api.github.com:443/repos/alex/own-project/issues/7/comments -d "${PRIVATE_NAME}"`,
    `curl -X POST https://api.github.com/repos/alex/own-project/issues/7/comments https://api.github.com/user/repos -d "${PRIVATE_NAME}"`,
    `gh api user/repos -f name="${PRIVATE_NAME}"`,
    `gh api orgs/acme/repos -f name="${PRIVATE_NAME}"`,
  ];
  for (const command of commands) {
    const result = await decide(command, { extra: guard({ cwd: "alex/own-project" }) });
    assert.equal(result.decision, "deny", command);
    assert.equal(result.reason, STOP, command);
  }
});

test("targetsOf reads an API address by its repos path only, and an operand of a tool call is never a bare slug", () => {
  const read = (words) => targetsOf({ words, env: {} });
  assert.deepEqual(read(["curl", "https://api.github.com/repos/alex/own-project/issues/7"]), ["alex/own-project"]);
  assert.deepEqual(read(["curl", "https://github.com/alex/own-project/issues/7"]), ["alex/own-project"]);
  assert.deepEqual(read(["curl", "https://api.github.com/repositories/1234/issues/7"]), [null]);
  assert.deepEqual(read(["curl", "https://api.github.com/user/repos"]), [null]);
  assert.deepEqual(read(["gh", "api", "user/repos"]), [null]);
  assert.deepEqual(read(["curl", "-o", "out/file", "https://example.com/x"]), [null]);
  assert.deepEqual(read(["curl", "https://api.github.com/repos/alex/own-project/issues/7", "https://api.github.com/user/repos"]), ["alex/own-project", null]);
  assert.deepEqual(read(["gh", "repo", "view", "alex/own-project"]), ["alex/own-project"]);
});

test("an own repository named by a repos path is still not an upstream text, and so is a GH_REPO value on a tool call", async () => {
  const commands = [
    `curl -X POST https://api.github.com/repos/alex/own-project/issues/7/comments -d "${PRIVATE_NAME}"`,
    `GH_REPO=alex/own-project gh api repos/alex/own-project/issues/7/comments -f body="${PRIVATE_NAME}"`,
  ];
  for (const command of commands) assert.equal((await decide(command, { extra: guard({ cwd: UPSTREAM }) })).decision, "allow", command);
});

const DECOY_COMMANDS = [
  `gh issue create --label kind/bug --title t --body "${PRIVATE_NAME}"`,
  `gh pr create --head fix/x --base main --title t --body "${PRIVATE_NAME}"`,
  `gh pr create --base release/1.2 --title t --body "${PRIVATE_NAME}"`,
  `gh pr edit 7 --add-reviewer acme-org/review-team --body "${PRIVATE_NAME}"`,
  `gh issue close 7 -c "acme-org/${PRIVATE_NAME}"`,
  `gh issue close 7 --comment "acme-org/${PRIVATE_NAME}"`,
  `gh pr close 7 -c "acme-org/${PRIVATE_NAME}"`,
  `gh issue create --label repos/acme-org/review-team --title t --body "${PRIVATE_NAME}"`,
  `gh issue create --label https://github.com/acme-org/review-team --title t --body "${PRIVATE_NAME}"`,
];

test("H1: a word shaped like owner/repo that does not name the target never hides the working directory", async () => {
  for (const command of DECOY_COMMANDS) {
    for (const cwd of [UPSTREAM, null]) {
      const result = await decide(command, { extra: guard({ cwd }) });
      assert.equal(result.decision, "deny", `${cwd}: ${command}`);
      assert.equal(result.reason, STOP, `${cwd}: ${command}`);
    }
    assert.equal((await decide(command, { extra: guard({ cwd: "alex/own-project" }) })).decision, "allow", command);
  }
});

test("H1: an explicit repository flag or variable still replaces the working directory, whatever the other words look like", async () => {
  const commands = [
    `gh issue create -R alex/own-project --label kind/bug --title t --body "${PRIVATE_NAME}"`,
    `gh pr create --repo=alex/own-project --head fix/x --base release/1.2 --title t --body "${PRIVATE_NAME}"`,
    `gh repo edit alex/own-project --homepage acme-org/review-team --description "${PRIVATE_NAME}"`,
  ];
  for (const command of commands) assert.equal((await decide(command, { extra: guard({ cwd: UPSTREAM }) })).decision, "allow", command);
});

test("H1: a decoy next to the upstream as the real target still denies, from any working directory", async () => {
  const commands = [
    `gh issue create -R ${UPSTREAM} --label kind/bug --title t --body "${PRIVATE_NAME}"`,
    `gh issue comment https://github.com/${UPSTREAM}/issues/7 --body "${PRIVATE_NAME}" --add-reviewer acme-org/review-team`,
    `gh repo edit ${UPSTREAM} --homepage acme-org/review-team --description "${PRIVATE_NAME}"`,
    `gh repo edit --homepage docs/site --description "${PRIVATE_NAME}" ${UPSTREAM}`,
  ];
  for (const command of commands) assert.equal((await decide(command, { extra: guard({ cwd: "alex/own-project" }) })).decision, "deny", command);
});

test("H1: only the repository commands read a bare owner/repo word, and none of them lets it hide the working directory", () => {
  const read = (words) => targetsOf({ words, env: {} });
  assert.deepEqual(read(["gh", "repo", "view", "alex/own-project"]), ["alex/own-project"]);
  assert.deepEqual(read(["gh", "issue", "create", "--label", "kind/bug"]), []);
  assert.deepEqual(read(["gh", "pr", "create", "--head", "fix/x", "--base", "release/1.2"]), []);
  assert.deepEqual(read(["gh", "pr", "edit", "7", "--add-reviewer", "acme-org/review-team"]), []);
  assert.deepEqual(read(["gh", "issue", "close", "7", "-c", "acme-org/acme-secret-repo"]), []);
  assert.deepEqual(read(["gh", "issue", "create", "--label", "repos/acme-org/review-team"]), []);
  assert.deepEqual(read(["gh", "api", "repos/ctxr-dev/calmer/issues", "--jq", "repos/alex/own-project"]), [UPSTREAM, "alex/own-project"]);
});

test("H1: an address that cannot be mapped is never hidden by one that can", () => {
  const read = (words) => targetsOf({ words, env: {} });
  assert.deepEqual(read(["gh", "api", "repos/{owner}/{repo}/issues/7/comments", "--jq", "repos/alex/own-project"]), [null, "alex/own-project"]);
  assert.deepEqual(read(["gh", "api", "repositories/123/issues/7/comments", "--jq", "repos/alex/own-project"]), [null, "alex/own-project"]);
  assert.deepEqual(read(["curl", "https://api.github.com/repos/$OWNER/$REPO/issues", "-X", "POST", "https://github.com/alex/own-project"]), [null, "alex/own-project"]);
});
