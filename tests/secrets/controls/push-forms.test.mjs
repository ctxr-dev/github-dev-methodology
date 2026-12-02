import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createMasker } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { decideOutbound } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/outbound.mjs";
import { parsePush, resolvePush } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushrange.mjs";
import { readCopy } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { commitFile, execFor, git, makeRepo } from "./gitfix.mjs";
import { DATA_DIR, newEnv, tempDir } from "./helpers.mjs";

const PUSH = ["git", "push"];
const masker = createMasker({ dataDir: DATA_DIR, env: {}, requireManifest: false, minRules: 0 });
const texts = readCopy(DATA_DIR);
const decide = (command, extra = {}) => decideOutbound({ client: "claude", call: { kind: "bash", command }, masker, texts, ...extra });

const VALUED_FORMS = [
  ["-o", "x"], ["--push-option", "x"], ["--push-option=x"], ["-ox"], ["-uo", "x"], ["-fuo", "x"],
  ["--receive-pack", "x"], ["--receive-pack=x"], ["--exec", "x"], ["--exec=x"],
  ["--recurse-submodules", "check"], ["--recurse-submodules=check"],
];
const PLAIN_FLAGS = [
  "-f", "--force", "-u", "--set-upstream", "-n", "--dry-run", "-q", "--quiet", "-v", "--verbose", "-d", "--delete", "-4", "-6", "--ipv4", "--ipv6",
  "--no-verify", "--verify", "--force-with-lease", "--force-with-lease=x:y", "--force-if-includes", "--atomic", "--prune", "--porcelain", "--thin", "--no-thin",
  "--progress", "--signed", "--signed=if-asked", "--no-signed", "--follow-tags", "--tags", "--all", "--branches", "--mirror", "--no-recurse-submodules",
];

test("every push option that takes a value leaves the remote and the refspecs where they were", () => {
  for (const form of VALUED_FORMS) {
    const parsed = parsePush([...PUSH, ...form, "origin", "a:b"]);
    assert.deepEqual([parsed.remoteArg, parsed.refspecs, parsed.flags.unknown], ["origin", ["a:b"], null], form.join(" "));
  }
});

test("--repo is the remote unless a remote operand is given, and no plain flag is taken for unknown", () => {
  assert.equal(parsePush([...PUSH, "--repo=origin"]).remoteArg, "origin");
  assert.equal(parsePush([...PUSH, "--repo", "origin"]).remoteArg, "origin");
  assert.deepEqual([parsePush([...PUSH, "--repo=x", "origin", "a:b"]).remoteArg, parsePush([...PUSH, "--repo=x", "origin", "a:b"]).refspecs], ["origin", ["a:b"]]);
  for (const flag of PLAIN_FLAGS) assert.equal(parsePush([...PUSH, flag, "origin"]).flags.unknown, null, flag);
});

test("an option that the parser does not know makes the push unreadable", () => {
  const { home } = newEnv();
  const { work } = makeRepo();
  assert.equal(parsePush([...PUSH, "--push-opt", "x", "origin"]).flags.unknown, "--push-opt");
  assert.equal(resolvePush({ exec: execFor(home), cwd: work, words: [...PUSH, "--push-opt", "x", "origin"] }).ok, false);
});

function detachedLeak() {
  const { home } = newEnv();
  const { work } = makeRepo();
  git(work, "switch", "-q", "--detach");
  const leak = commitFile(work, "leak.txt", `token ${SEED}\n`);
  git(work, "switch", "-q", "-");
  return { exec: execFor(home), work, leak };
}

test("a refspec that no branch holds is scanned behind every option form and behind a remote that is not configured", () => {
  const { exec, work, leak } = detachedLeak();
  for (const form of [[], ...VALUED_FORMS]) {
    const range = resolvePush({ exec, cwd: work, words: [...PUSH, ...form, "origin", `${leak}:refs/heads/leak`] });
    assert.deepEqual(range.commits.map((commit) => commit.id), [leak], form.join(" "));
  }
  const unnamed = resolvePush({ exec, cwd: work, words: [...PUSH, "sibling", `${leak}:refs/heads/leak`] });
  assert.ok(unnamed.commits.some((commit) => commit.id === leak));
});

test("the HEAD alias @ is scanned as HEAD, bare or as the source of a refspec", () => {
  const { home } = newEnv();
  const { work } = makeRepo();
  const leak = commitFile(work, "leak.txt", `token ${SEED}\n`);
  for (const operands of [["origin", "@"], ["origin", "@:refs/heads/leak"], ["origin", "+@:refs/heads/leak"]]) {
    const range = resolvePush({ exec: execFor(home), cwd: work, words: [...PUSH, ...operands] });
    assert.deepEqual(range.commits.map((commit) => commit.id), [leak], operands.join(" "));
  }
});

function otherBranchLeak() {
  const { home } = newEnv();
  const { work } = makeRepo();
  git(work, "switch", "-q", "-c", "other");
  git(work, "push", "-q", "origin", "other");
  const leak = commitFile(work, "leak.txt", `token ${SEED}\n`);
  git(work, "switch", "-q", "-");
  return { exec: execFor(home), work, leak };
}

const BARE_CONFIGS = [
  ["remote.origin.push", "refs/heads/*:refs/heads/*"],
  ["remote.origin.push", "refs/heads/other:refs/heads/other"],
  ["push.default", "matching"],
  ["remote.origin.mirror", "true"],
];

for (const [key, value] of BARE_CONFIGS) {
  for (const operands of [[], ["origin"]]) {
    test(`a bare push with ${key}=${value} scans the commits that git would send${operands.length ? " to the named remote" : ""}`, () => {
      const { exec, work, leak } = otherBranchLeak();
      git(work, "config", key, value);
      const range = resolvePush({ exec, cwd: work, words: [...PUSH, ...operands] });
      assert.ok(range.ok);
      assert.ok(range.commits.some((commit) => commit.id === leak));
    });
  }
}

test("a bare push with the default, the current or the upstream setting sends the current branch only", () => {
  for (const value of ["simple", "current", "upstream"]) {
    const { exec, work } = otherBranchLeak();
    git(work, "config", "push.default", value);
    assert.deepEqual(resolvePush({ exec, cwd: work, words: PUSH }).commits, [], value);
  }
});

const GLOBAL_OPTIONS = ["--git-dir /x", "--git-dir=/x", "--work-tree x", "--work-tree=x", "--namespace n", "--super-prefix x", "--attr-source HEAD", "--config-env=a=B", "-c a=b -C .", "-C . --git-dir /x", "-ca=b", "--no-pager"];

for (const options of GLOBAL_OPTIONS) {
  test(`git ${options} commit and tag still carry their message to the secret check`, async () => {
    assert.equal((await decide(`git ${options} commit -m "${SEED}"`)).decision, "deny");
    assert.equal((await decide(`git ${options} tag -a v1 -m "${SEED}"`)).decision, "deny");
  });
}

test("a git command behind a global option that is not a commit or a tag is not read as one", async () => {
  assert.equal((await decide(`git --git-dir /x status`)).decision, "allow");
  assert.equal((await decide(`git --git-dir /x log --grep ${SEED}`)).decision, "allow");
});

test("a message or a message file that is joined to its option is checked like a separate one", async () => {
  const cwd = tempDir("msg");
  writeFileSync(join(cwd, "msg.txt"), `token ${SEED}\n`);
  for (const command of [`git commit -m${SEED}`, `git commit -am${SEED}`, `git tag -a v1 -m${SEED}`, "git commit -Fmsg.txt", "git commit --file=msg.txt", "git commit -aFmsg.txt"]) {
    assert.equal((await decide(command, { cwd })).decision, "deny", command);
  }
  assert.equal((await decide("git commit -m hello", { cwd })).decision, "allow");
});
