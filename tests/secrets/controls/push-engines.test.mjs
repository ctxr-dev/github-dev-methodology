import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { createExec } from "../../../plugins/calmer/skills/calmer/scripts/core/exec.mjs";
import { checkPush } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
import { readCopy } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/status.mjs";
import { SEED } from "../../seams/lib/masker.mjs";
import { commitFile, makeRepo } from "./gitfix.mjs";
import { DATA_DIR, NOW, newEnv, tempDir } from "./helpers.mjs";

const TEXTS = readCopy(DATA_DIR);
const REPO = "github.com/acme/shop";
const SCANNERS = ["gitleaks", "betterleaks", "trufflehog", "kingfisher", "titus"];

function installScanners(home) {
  const bin = tempDir("scanners");
  const ran = join(bin, "ran");
  const recorded = {};
  for (const name of SCANNERS) {
    const path = join(bin, name);
    writeFileSync(path, `#!/bin/sh\necho ${name} >> "${ran}"\nexit 0\n`);
    chmodSync(path, 0o755);
    recorded[name] = path;
  }
  mkdirSync(join(home, "state"), { recursive: true });
  const git = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
  writeFileSync(join(home, "state", "tool-paths"), JSON.stringify({ git, ...recorded }));
  return { bin, ran, git };
}

function recordingExec(home, bin) {
  const started = [];
  const record = (impl) => (path, ...rest) => {
    started.push(path);
    return impl(path, ...rest);
  };
  const env = { ...process.env, PATH: [bin, process.env.PATH].join(delimiter), GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" };
  return { started, exec: createExec({ home, env, spawnSyncImpl: record(spawnSync), spawnImpl: record(spawn) }) };
}

test("no external scanner starts when gitleaks, Betterleaks, TruffleHog, Kingfisher and Titus are installed", async () => {
  const env = newEnv();
  const repo = makeRepo();
  const { bin, ran, git } = installScanners(env.home);
  const { started, exec } = recordingExec(env.home, bin);
  const deps = { ...env, ...repo, exec, cwd: repo.work, root: repo.work, repo: REPO, texts: TEXTS, words: ["git", "push"], clock: () => NOW };
  commitFile(repo.work, "clean.txt", "nothing secret\n");
  assert.equal((await checkPush(deps)).decision, "allow");
  commitFile(repo.work, "config/dev.env", `DEPLOY_VALUE=${SEED}\n`);
  assert.equal((await checkPush(deps)).decision, "deny");
  assert.ok(started.length > 0);
  assert.deepEqual([...new Set(started)], [git]);
  assert.equal(existsSync(ran), false);
});
