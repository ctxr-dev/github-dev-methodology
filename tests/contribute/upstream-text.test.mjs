import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createMasker } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { decideOutbound } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/outbound.mjs";
import { readCopy } from "../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { createUpstreamTextCheck, targetsOf } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/upstream-text.mjs";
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
