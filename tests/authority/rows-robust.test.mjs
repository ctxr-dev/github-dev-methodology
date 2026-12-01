import assert from "node:assert/strict";
import { test } from "node:test";
import { REASON_MAX } from "../../plugins/calmer/skills/calmer/scripts/core/authority/reasons.mjs";
import { rows as askRows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-ask.mjs";
import { rows as denyRows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-deny.mjs";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";

const PORTS = { readGitAliases: () => "alias.co checkout", readGhAliases: () => "", readScript: () => ({ kind: "unreadable" }), cwd: "/work/repo" };

const WORDS = [
  "git", "gh", "calmer", "claude", "codex", "omp", "env", "sudo", "sh", "bash", "-c", "launchctl", "npm", "run", "rm", "rmdir", "find", "node", "-e",
  "push", "commit", "config", "worktree", "remove", "fetch", "checkout", "switch", "apply", "remote", "update-ref", "api", "graphql", "pr", "review", "comment", "extension", "plugin", "marketplace", "probe", "secrets", "allow",
  "-f", "-ff", "-rf", "-n", "-an", "-e", "-C", "-c", "-u", "-S", "--", "-", "--force", "--no-verify", "--no-v", "--allow-empty", "--edit", "--approve", "--yolo", "--bare", "--permission-mode", "--input", "--delete", "-delete", "--recursive",
  "HUSKY=0", "SKIP=x", "HOME=/x", "LEFTHOOK=0", "TZ=UTC", "CALMER_GUARD=off", "GIT_DIR=x", "export", "declare", "-x",
  "origin", "+main", "refs/remotes/origin/b", "pull/9/head", "FETCH_HEAD", "dev:omp", "setenv", "setenv", "/wt/a", "/work/repo", ".", "~", "~/x", "$X", "${X}", "$(x)", "`x`", "*", "{a,b}", "'", "\"", "\\", "x y", "'x y'", "\"$X\"",
  "-f", "query=@f", "event=APPROVE", "enforcement=disabled", "query=mutation { resolveReviewThread }", "repos/o/r/rulesets/7", "-X", "DELETE", "PATCH",
];

const JOINERS = [" ", " ", " ", " ", " && ", " ; ", " | ", " || ", "\n", " > ", " < ", " & "];

function lcg(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function calls(count) {
  const next = lcg(20260801);
  const pick = (list) => list[Math.floor(next() * list.length)];
  return Array.from({ length: count }, () => {
    const length = 1 + Math.floor(next() * 9);
    let text = "";
    for (let index = 0; index < length; index += 1) text += (index === 0 ? "" : pick(JOINERS)) + pick(WORDS);
    return text;
  });
}

const CONTEXTS = [
  {},
  { cwd: "/work/repo", home: "/home/user", calmerRepo: true, worktreeRoots: { leased: ["/wt/a"], main: "/work/repo" }, readFile: () => ({ kind: "file", text: "mutation { dismissPullRequestReview }" }) },
  { cwd: "/", home: null, calmerRepo: false, worktreeRoots: null },
];

test("no row throws on a generated call, and every result is a well-formed decision", () => {
  const rows = [...denyRows, ...askRows];
  let judged = 0;
  let hits = 0;
  for (const text of calls(2500)) {
    const { units } = unwrap(text, PORTS);
    for (const base of CONTEXTS) {
      const context = { ...base, units };
      for (const unit of units) {
        for (const row of rows) {
          const hit = row.match(unit, context);
          judged += 1;
          if (hit === null) continue;
          hits += 1;
          assert.ok(["deny", "ask"].includes(hit.decision), `${row.id}: ${text}`);
          assert.equal(hit.rule, row.id, text);
          assert.ok(typeof hit.reason === "string" && hit.reason.startsWith(`${row.id}: `) && hit.reason.length <= REASON_MAX, `${row.id}: ${text}`);
          assert.ok(hit.decision === "deny" || !hit.reason.includes("terminal."), `${row.id}: ${text}`);
        }
      }
    }
  }
  assert.ok(judged > 20000, `${judged} judgements`);
  assert.ok(hits > 50, `${hits} hits`);
});

test("the same call gives the same answer on every run, with or without the unit list", () => {
  const rows = [...denyRows, ...askRows];
  for (const text of calls(300)) {
    const { units } = unwrap(text, PORTS);
    const once = units.flatMap((unit) => rows.map((row) => JSON.stringify(row.match(unit, { units, cwd: "/work/repo" }))));
    const twice = units.flatMap((unit) => rows.map((row) => JSON.stringify(row.match(unit, { units, cwd: "/work/repo" }))));
    assert.deepEqual(once, twice, text);
    for (const unit of units) for (const row of rows) assert.doesNotThrow(() => row.match(unit, { cwd: "/work/repo" }), `${row.id}: ${text}`);
  }
});
