import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, test } from "node:test";
import { main } from "../../plugins/calmer/skills/calmer/scripts/calmer.mjs";
import { EXIT, createOutput, resetMasker } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { writeFiles } from "../seams/lib/tmp.mjs";
import { makeEnv } from "./lib/env.mjs";

afterEach(() => resetMasker());

function configured(t) {
  const env = makeEnv(t);
  env.account = join(env.base, "account");
  writeFiles(env.account, { ".calmer.configured": `${env.home}\n` });
  const saved = { GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL, GIT_CONFIG_NOSYSTEM: process.env.GIT_CONFIG_NOSYSTEM };
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" });
  t.after(() => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  return env;
}

async function dispatch(env, argv, contextPack) {
  const out = [];
  const err = [];
  const output = createOutput({ out: (text) => out.push(text), err: (text) => err.push(text), masker: { mask: (text) => text } });
  const makeContext = (base) => ({ ...base, accountHome: env.account, cwd: env.repo, env: { CLAUDE_CODE_SESSION_ID: "sess-brief-1" }, contextPack });
  const code = await main(argv, { output, makeContext });
  return { code, out: out.join(""), err: err.join("") };
}

function recordingPack() {
  const asked = [];
  return { asked, pack: async (call) => { asked.push(call); return ["pack from the brief"]; } };
}

const worktreeOf = (env) => join(env.home, "worktrees/github.com/acme/widgets/feat-abc-1");

test("work --brief-file hands the absolute brief path to the context pack with the key and prints its lines", async (t) => {
  const env = configured(t);
  const brief = join(env.base, "brief.md");
  writeFileSync(brief, "## Acceptance\n- [ ] `npm test` -> exits 0\n");
  const { asked, pack } = recordingPack();
  const worked = await dispatch(env, ["work", "ABC-1", "--branch", "feat/abc-1", "--brief-file", brief], pack);
  assert.deepEqual([worked.code, worked.err], [0, ""]);
  assert.equal(asked.length, 1);
  assert.equal(asked[0].key, "ABC-1");
  assert.equal(asked[0].briefFile, brief);
  assert.match(worked.out, /^pack from the brief$/m);
  assert.equal(existsSync(worktreeOf(env)), true);
});

test("a relative brief path is resolved against the folder the command runs in", async (t) => {
  const env = configured(t);
  writeFileSync(join(env.repo, "brief.md"), "text\n");
  const { asked, pack } = recordingPack();
  const worked = await dispatch(env, ["work", "ABC-1", "--branch", "feat/abc-1", "--brief-file", "brief.md"], pack);
  assert.equal(worked.code, 0, worked.err);
  assert.equal(asked[0].briefFile, resolve(env.repo, "brief.md"));
});

test("without --brief-file the pack is not given a brief path", async (t) => {
  const env = configured(t);
  const { asked, pack } = recordingPack();
  assert.equal((await dispatch(env, ["work", "ABC-1", "--branch", "feat/abc-1"], pack)).code, 0);
  assert.equal(asked.length, 1);
  assert.equal(Object.hasOwn(asked[0], "briefFile"), false);
});

test("a missing brief file is refused with one clear line, before any lease or worktree exists", async (t) => {
  const env = configured(t);
  const { asked, pack } = recordingPack();
  const missing = join(env.base, "no-such-brief.md");
  const worked = await dispatch(env, ["work", "ABC-1", "--branch", "feat/abc-1", "--brief-file", missing], pack);
  assert.equal(worked.code, EXIT.usage);
  assert.equal(worked.out.trim(), `calmer: the brief file ${missing} cannot be read: it does not exist`);
  assert.deepEqual(asked, []);
  assert.equal(existsSync(worktreeOf(env)), false);
  const kit = env.kit();
  assert.equal(existsSync(kit.chains.dirOf(kit.repository.identity, "ABC-1")), false);
});

test("a folder is refused as a brief file", async (t) => {
  const env = configured(t);
  const folder = join(env.base, "briefs");
  mkdirSync(folder);
  const worked = await dispatch(env, ["work", "ABC-1", "--branch", "feat/abc-1", "--brief-file", folder], recordingPack().pack);
  assert.equal(worked.code, EXIT.usage);
  assert.equal(worked.out.trim(), `calmer: the brief file ${folder} cannot be read: it is not a regular file`);
});

test("a brief file that this user cannot read is refused", { skip: process.getuid?.() === 0 }, async (t) => {
  const env = configured(t);
  const brief = join(env.base, "locked.md");
  writeFileSync(brief, "text\n");
  chmodSync(brief, 0o000);
  t.after(() => existsSync(brief) && chmodSync(brief, 0o600));
  const worked = await dispatch(env, ["work", "ABC-1", "--branch", "feat/abc-1", "--brief-file", brief], recordingPack().pack);
  assert.equal(worked.code, EXIT.usage);
  assert.equal(worked.out.trim(), `calmer: the brief file ${brief} cannot be read: permission denied`);
  assert.equal(existsSync(worktreeOf(env)), false);
});

test("--brief-file without a value or without a work key is a usage error", async (t) => {
  const env = configured(t);
  const brief = join(env.base, "brief.md");
  writeFileSync(brief, "text\n");
  const noValue = await dispatch(env, ["work", "ABC-1", "--brief-file"], recordingPack().pack);
  assert.equal(noValue.code, EXIT.usage);
  assert.match(noValue.out, /--brief-file needs a value/);
  const noKey = await dispatch(env, ["work", "--brief-file", brief], recordingPack().pack);
  assert.equal(noKey.code, EXIT.usage);
  assert.match(noKey.out, /--brief-file needs a work key/);
});
