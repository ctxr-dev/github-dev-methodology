import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { FACTS, NO_SCRIPT, REAL_SCRIPT } from "../protected-verdict-lib.mjs";
import { STUB_PATTERNS, withPermissions } from "./decide-kit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL = join(HERE, "..", "..", "..", "plugins", "calmer", "skills", "calmer");

export const CLIENTS = ["claude", "codex", "omp"];
export const AUTHORITIES = ["never", "ask", "scoped"];

function applyMutation(root, mutation) {
  const path = mutation.asset === undefined ? join(root, "scripts", "core", "authority", mutation.file) : join(root, "assets", "guard", mutation.asset);
  const source = readFileSync(path, "utf8");
  const count = source.split(mutation.from).length - 1;
  assert.equal(count >= 1, true, `the mutated text is gone from ${mutation.file ?? mutation.asset}: ${mutation.from}`);
  if (mutation.all !== true) assert.equal(count, 1, `the mutated text is not unique in ${mutation.file ?? mutation.asset}: ${mutation.from}`);
  writeFileSync(path, source.split(mutation.from).join(mutation.to));
}

export function stage(mutations = []) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "authority-mutant-")));
  mkdirSync(join(root, "scripts"), { recursive: true });
  cpSync(join(SKILL, "scripts", "core"), join(root, "scripts", "core"), { recursive: true });
  cpSync(join(SKILL, "assets"), join(root, "assets"), { recursive: true });
  for (const mutation of mutations) applyMutation(root, mutation);
  const modules = new Map();
  const load = async (name) => {
    if (!modules.has(name)) modules.set(name, await import(pathToFileURL(join(root, "scripts", "core", "authority", name)).href));
    return modules.get(name);
  };
  return { root, load, drop: () => rmSync(root, { recursive: true, force: true }) };
}

export const PORTS = { readGitAliases: () => "", readGhAliases: () => "", readScript: NO_SCRIPT };

export async function deciderOf(staged) {
  const { decide } = await staged.load("decide.mjs");
  const { protectedVerdict } = await staged.load("protected.mjs");
  return (call, extra = {}) => decide(call, contextOf(protectedVerdict, extra));
}

export function contextOf(protectedVerdict, extra = {}) {
  const { permissions = "ask", facts = {}, ports = {}, ...rest } = extra;
  return {
    client: "claude",
    cap: {},
    config: { setUp: true, permissions: typeof permissions === "string" ? withPermissions(permissions) : permissions },
    patterns: STUB_PATTERNS,
    markers: [],
    lease: { branch: "feat/x" },
    cwd: "/h/work/repo",
    calmerScript: REAL_SCRIPT,
    protectedFacts: { ...FACTS, ...facts },
    protectedVerdict,
    ports: { ...PORTS, ...ports },
    ...rest,
  };
}

export async function outcomesOf(decide, probes) {
  const failures = [];
  for (const probe of probes) {
    const { text, expect, ...extra } = probe;
    const clients = extra.client === undefined ? ["claude"] : [extra.client];
    for (const client of clients) {
      const result = await decide(text, { ...extra, client });
      const outcome = typeof expect === "function" ? expect(result) : result.decision === expect;
      if (!outcome) failures.push(`${client} ${JSON.stringify(extra.permissions ?? "ask")}: ${JSON.stringify(text)} gave ${result.decision} ${result.rule}`);
    }
  }
  return failures;
}

export function mutantSuite({ test, label, cases, mutants, decider = deciderOf }) {
  test(`${label}: the unmutated module passes every case`, async () => {
    const staged = stage();
    try {
      const decide = await decider(staged);
      for (const [id, probes] of Object.entries(cases)) assert.deepEqual(await outcomesOf(decide, probes), [], id);
    } finally {
      staged.drop();
    }
  });
  for (const mutant of mutants) {
    test(`${mutant.id}: ${mutant.name}`, async () => {
      const staged = stage(mutant.edits);
      try {
        const decide = await decider(staged);
        const failures = [];
        for (const id of mutant.cases) {
          assert.equal(cases[id] !== undefined, true, `the case ${id} is not written`);
          failures.push(...(await outcomesOf(decide, cases[id])));
        }
        assert.equal(failures.length > 0, true, `no case noticed the mutant ${mutant.id}: ${mutant.name}`);
      } finally {
        staged.drop();
      }
    });
  }
}

export const swap = (file, from, to, extra = {}) => ({ file, from, to, ...extra });
export const swapAsset = (asset, from, to, extra = {}) => ({ asset, from, to, ...extra });
