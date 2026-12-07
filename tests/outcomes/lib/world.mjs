import { readFileSync } from "node:fs";
import { join } from "node:path";

export const REPO_ROOT = join(import.meta.dirname, "..", "..", "..");
export const SCRIPTS = join(REPO_ROOT, "plugins/calmer/skills/calmer/scripts");
export const NOW = "2026-12-01T09:40:00.000Z";
export const SHA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

const person = (id, login, kind, association, writeAccess) => ({ id, login, kind, association, writeAccess });

export const PEOPLE = Object.freeze({
  octo: person("u1", "octo", "human", "owner", true),
  dana: person("u2", "dana", "human", "member", true),
  mallory: person("u9", "mallory", "human", "contributor", false),
  bot: person("b1", "reviewer[bot]", "bot", "none", false),
  dependabot: person("b2", "dependabot[bot]", "bot", "none", false),
  unreadable: person("u7", "pat", "human", "member", null),
  team: person("t1", "acme/security", "unknown", "none", false),
  imposter: person("u8", "reviewer[bot]", "human", "contributor", false),
});

const reviewer = (kind, who, id, rules = {}) => ({ kind, who, id, when: "always", rules });

export const REVIEWERS = Object.freeze({
  dana: reviewer("human", "dana", "u2"),
  "dana-backup": { ...reviewer("human", "dana", "u2"), when: "fallback" },
  "bot-advisory": reviewer("bot", "reviewer[bot]", "b1", { mode: "advisory" }),
  "bot-gate": reviewer("bot", "reviewer[bot]", "b1", { mode: "gate" }),
  "bot-approvals": reviewer("bot", "reviewer[bot]", "b1", { mode: "approvals_count" }),
  team: reviewer("team", "acme/security", "t1"),
  noid: { kind: "human", who: "nobody", id: "", when: "always", rules: {} },
});

export const POLICY = Object.freeze({ timeout_min: 15, round_cap: { ci: 2, review: 3 } });

export function hydrate(value) {
  if (typeof value === "string" && value.startsWith("@")) return PEOPLE[value.slice(1)] ?? REVIEWERS[value.slice(1)] ?? value;
  if (Array.isArray(value)) return value.map(hydrate);
  if (value !== null && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, hydrate(item)]));
  return value;
}

export function baseSnapshot() {
  return {
    id: "github.com/o/r#12", headSha: SHA, headPushedAt: "2026-12-01T09:00:00.000Z", viewerPermission: "write", draft: false,
    ci: { state: "completed", result: "success" },
    checks: [{ name: "test", required: true, state: "completed", result: "success", attempt: 1, failureClass: null }],
    reviews: [], threads: [], requested: [], decision: "none", mergeState: "clean", queue: null,
    history: { ciRedHeads: [], reviewRedHeads: [] }, author: PEOPLE.octo, updatedAt: "2026-12-01T09:31:00.000Z",
  };
}

export function inputOf(testCase) {
  const patch = hydrate(testCase.patch ?? {});
  return {
    snapshot: { ...baseSnapshot(), ...patch },
    reviewers: Object.fromEntries(Object.entries(testCase.reviewers ?? {}).map(([name, ref]) => [name, REVIEWERS[String(ref).slice(1)]])),
    policy: { ...POLICY, ...(testCase.policy ?? {}) },
    authority: testCase.authority ?? "ask",
    lease: "lease" in testCase ? testCase.lease : { key: "ENG-12" },
    now: testCase.now ?? NOW,
    pollState: testCase.pollState ?? { unknownReads: 0 },
  };
}

export const readJson = (path) => JSON.parse(readFileSync(join(REPO_ROOT, path), "utf8"));
