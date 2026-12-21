import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { SCRIPT_STEPS, runScriptStep } from "../tools/gate/steps.mjs";
import { put, tempDir } from "./helpers.mjs";

const REAL_HOME = "/home/that-no-hermetic-step-may-see";
const PRINT_ENV = 'node -e "const e = process.env; console.log(JSON.stringify({ home: e.HOME, account: e.GATE_ACCOUNT_HOME, gitConfig: e.GIT_CONFIG_GLOBAL, xdgConfig: e.XDG_CONFIG_HOME }))"';
const CALLER_CONFIG = { GIT_CONFIG_GLOBAL: "/caller/signs-tags.gitconfig", XDG_CONFIG_HOME: "/caller/xdg" };

function seenBy(name, account, extra = {}) {
  const step = SCRIPT_STEPS.find((candidate) => candidate.name === name);
  const scripts = { [step.script]: PRINT_ENV };
  const dir = tempDir("gate-home-");
  put(dir, "package.json", `${JSON.stringify({ name: "fixture", version: "1.0.0", scripts })}\n`);
  const env = { ...process.env, HOME: REAL_HOME, GATE_ACCOUNT_HOME: account, ...extra };
  const { output } = runScriptStep({ step, dir, env, scripts });
  return JSON.parse(output.split("\n").find((line) => line.startsWith("{")));
}

test("only the offline steps run with a fresh HOME", () => {
  assert.deepEqual(SCRIPT_STEPS.filter((step) => step.isolatedHome).map((step) => step.name), ["unit", "e2e", "openspec", "mutate"]);
});

test("an offline step never sees the real HOME, gets the account folder as a parameter and leaves no HOME behind", () => {
  const account = tempDir("gate-account-");
  for (const name of ["unit", "e2e", "openspec", "mutate"]) {
    const seen = seenBy(name, account);
    assert.notEqual(seen.home, REAL_HOME, name);
    assert.equal(seen.account, account, name);
    assert.equal(existsSync(seen.home), false, `${name} leaves its HOME behind`);
  }
});

test("an offline step never sees the git config or the config folder of the caller, so a config that signs tags cannot reach its tests", () => {
  const account = tempDir("gate-account-");
  for (const name of ["unit", "e2e", "openspec", "mutate"]) {
    const seen = seenBy(name, account, CALLER_CONFIG);
    assert.ok(seen.gitConfig?.startsWith(seen.home), `${name} reads the git config of the caller`);
    assert.ok(seen.xdgConfig?.startsWith(seen.home), `${name} reads the config folder of the caller`);
  }
});

test("the client and live steps keep the git config and the config folder of the caller", () => {
  const account = tempDir("gate-account-");
  for (const name of ["e2e:clients", "e2e:live"]) {
    const seen = seenBy(name, account, CALLER_CONFIG);
    assert.equal(seen.gitConfig, CALLER_CONFIG.GIT_CONFIG_GLOBAL, name);
    assert.equal(seen.xdgConfig, CALLER_CONFIG.XDG_CONFIG_HOME, name);
  }
});

test("the client and live steps keep the real HOME, because the clients and the token live there", () => {
  const account = tempDir("gate-account-");
  for (const name of ["e2e:clients", "e2e:live"]) {
    const seen = seenBy(name, account);
    assert.equal(seen.home, REAL_HOME, name);
    assert.equal(seen.account, account, name);
  }
});
