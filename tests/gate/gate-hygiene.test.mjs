import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { REPO_ROOT, git, put, tempDir } from "./helpers.mjs";

const SIGNING_CONFIG = "[tag]\n\tgpgSign = true\n[commit]\n\tgpgSign = true\n[gpg]\n\tprogram = /usr/bin/false\n";

test("the git helper of the gate tests commits and tags when the user config signs both", () => {
  const config = join(tempDir("signing-config-"), "gitconfig");
  writeFileSync(config, SIGNING_CONFIG);
  const previous = process.env.GIT_CONFIG_GLOBAL;
  process.env.GIT_CONFIG_GLOBAL = config;
  try {
    const dir = tempDir("signing-repo-");
    git(dir, "init", "-q");
    put(dir, "a.txt", "a\n");
    git(dir, "add", "-A");
    assert.doesNotThrow(() => git(dir, "commit", "-q", "-m", "first"));
    assert.doesNotThrow(() => git(dir, "tag", "v1.0.0"));
    assert.equal(git(dir, "tag", "--list"), "v1.0.0");
  } finally {
    if (previous === undefined) delete process.env.GIT_CONFIG_GLOBAL;
    else process.env.GIT_CONFIG_GLOBAL = previous;
  }
});

test("the developer docs state what the gate cannot stop", () => {
  const text = readFileSync(join(REPO_ROOT, "docs", "dev", "openspec.md"), "utf8");
  assert.match(text, /record guards against mistakes, not deliberate forging/);
  assert.match(text, /`GATE_ACCOUNT_HOME` chooses where records are read/);
  assert.match(text, /`git push --no-verify` or a `core\.hooksPath` override skips it/);
  assert.match(text, /nothing on the server checks `feat\/v2`/);
  assert.match(text, /handlers that a feature change owns are on the owner-merge list and under no gate prefix/);
});

test("the page for outside pull requests says that the record does not stop a person and where the records are read", () => {
  const text = readFileSync(join(REPO_ROOT, "docs", "dev", "outside-pull-requests.md"), "utf8");
  assert.match(text, /record guards against mistakes, not deliberate forging/);
  assert.match(text, /`GATE_ACCOUNT_HOME` chooses where records are read/);
  assert.match(text, /`git push --no-verify` skips the pre-push hook/);
});
