import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { contextOf as decideContext } from "./decide-kit.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SKILL = join(HERE, "..", "..", "..", "plugins", "calmer", "skills", "calmer");
const AUTHORITY = join("scripts", "core", "authority");

export const FACTS = Object.freeze({
  account: "/h",
  calmerHome: "/h/.calmer",
  env: {},
  recordedTools: ["/opt/node/bin/node", "/opt/bin/gh"],
  gitConfigFiles: ["/h/.gitconfig"],
  ompCatalogs: [],
  ompSources: [],
  gitDirs: ["/h/work/repo/.git"],
  realpath: (path) => path,
});

export const REAL_SCRIPT = "/h/.claude/plugins/cache/calmer/calmer/1.0.0/skills/calmer/scripts/calmer.mjs";
const NO_SCRIPT = () => ({ kind: "unreadable" });

export async function stage(mutation) {
  const root = mkdtempSync(join(tmpdir(), "mutant-b-"));
  cpSync(SKILL, root, { recursive: true });
  for (const edit of mutation === null ? [] : [mutation].flat()) {
    const path = join(root, edit.file.startsWith("assets/") ? "" : AUTHORITY, edit.file);
    const source = readFileSync(path, "utf8");
    assert.equal(source.includes(edit.from), true, `the mutated text is gone from ${edit.file}: ${edit.from}`);
    writeFileSync(path, edit.all === true ? source.replaceAll(edit.from, edit.to) : source.replace(edit.from, edit.to));
  }
  const load = (name) => import(pathToFileURL(join(root, AUTHORITY, name)).href);
  const { protectedVerdict } = await load("protected.mjs");
  const { decide } = await load("decide.mjs");
  return { root, protectedVerdict, decide, load, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

export function protectedContext(extra = {}) {
  const { facts = {}, ports = {}, ...rest } = extra;
  return { client: "claude", patterns: [], cwd: "/h/work/repo", calmerScript: REAL_SCRIPT, protectedFacts: { ...FACTS, ...facts }, ports: { readGitAliases: () => "", readGhAliases: () => "", readScript: NO_SCRIPT, ...ports }, ...rest };
}

const outcomeOfHits = (hits) => (hits.some((hit) => hit.decision === "deny") ? "deny" : hits.length > 0 ? "ask" : "allow");

export async function protectedOutcome(api, call, extra = {}) {
  const { hits } = await api.protectedVerdict(call, protectedContext(extra));
  return { decision: outcomeOfHits(hits), rules: hits.flatMap((hit) => [hit.rule, ...(hit.ids ?? []).map((id) => `${hit.rule}:${id}`)]) };
}

export async function decideOutcome(api, call, extra = {}) {
  const { facts = {}, ports = {}, ...rest } = extra;
  const context = decideContext({
    cwd: "/h/work/repo",
    calmerScript: REAL_SCRIPT,
    protectedFacts: { ...FACTS, ...facts },
    protectedVerdict: api.protectedVerdict,
    ports: { cwd: rest.cwd ?? "/h/work/repo", readGitAliases: () => "", readGhAliases: () => "", readScript: NO_SCRIPT, ...ports },
    ...rest,
  });
  const result = await api.decide(call, context);
  return { decision: result.decision, rules: result.findings.map((finding) => finding.rule) };
}

export async function failures(api, probes) {
  const found = [];
  for (const probe of probes) {
    if (typeof probe === "function") {
      found.push(...(await probe(api).catch((error) => [`threw ${error.message}`])));
      continue;
    }
    const run = probe.level === "decide" ? decideOutcome : protectedOutcome;
    const got = await run(api, probe.call, probe.extra ?? {}).catch((error) => ({ decision: `threw ${error.message}`, rules: [] }));
    const ruleMissing = probe.rule !== undefined && !got.rules.includes(probe.rule);
    const ruleSeen = probe.notRule !== undefined && got.rules.includes(probe.notRule);
    if ((probe.expect !== null && got.decision !== probe.expect) || ruleMissing || ruleSeen) found.push(`${typeof probe.call === "string" ? probe.call : JSON.stringify(probe.call)}: wanted ${probe.expect} ${probe.rule ?? ""}, got ${got.decision} ${got.rules.join(",")}`);
  }
  return found;
}

const at = (level, expect, calls, extra, rule, notRule) => calls.map((call) => ({ level, expect, call, extra, rule, notRule }));
export const protectedProbes = (expect, calls, extra, rule) => at("protected", expect, calls, extra, rule);
export const decideProbes = (expect, calls, extra, rule) => at("decide", expect, calls, extra, rule);
export const withoutRule = (level, calls, notRule, extra) => at(level, null, calls, extra, undefined, notRule);

export function runMutants(testFn, groups, mutants) {
  testFn("the unmutated modules pass the killing cases of every mutant here", async () => {
    const found = [];
    for (const [id, probes] of Object.entries(groups)) found.push(...(await failuresOf(probes)).map((line) => `${id} ${line}`));
    assert.deepEqual(found, []);
  });
  for (const [id, label, mutation] of mutants) testFn(`${id}: ${label}`, () => assertKilled(label, mutation, groups[id]));
}

async function failuresOf(probes) {
  const api = await stage(null);
  try {
    return await failures(api, probes);
  } finally {
    api.cleanup();
  }
}

export async function assertKilled(label, mutation, probes) {
  const api = await stage(mutation);
  try {
    const seen = await failures(api, probes);
    if (process.env.MUTANT_TRACE) console.log(`TRACE ${label} :: ${seen.length} :: ${seen[0]}`);
    assert.equal(seen.length > 0, true, `no probe noticed the mutant: ${label}`);
  } finally {
    api.cleanup();
  }
}
