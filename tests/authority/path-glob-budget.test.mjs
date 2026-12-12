import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_DEADLINE_MS, runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { SHELL_TEXT_LIMIT } from "../../plugins/calmer/skills/calmer/scripts/clients/limits.mjs";
import { componentMatches, patternMatchesComponents } from "../../plugins/calmer/skills/calmer/scripts/core/authority/path-glob.mjs";
import { allLocks, hookWorld } from "../launcher/lib/hook-world.mjs";
import { masker } from "../launcher/lib/secret-env.mjs";

const CLIENTS = ["claude", "codex", "omp"];
const SHELL_TOOL = { claude: "Bash", codex: "Bash", omp: "bash" };
const MODE = { claude: "default", codex: "bypassPermissions", omp: "default" };
const BRANCH_DELETE = ["git", "branch", "-" + "D", "feat/x"].join(" ");

function reference(pattern, components, p = 0, c = 0) {
  if (p === pattern.length) return c === components.length;
  if (pattern[p] === "**") {
    for (let k = c; k <= components.length; k += 1) if (reference(pattern, components, p + 1, k)) return true;
    return false;
  }
  return c < components.length && componentMatches(pattern[p], components[c]) && reference(pattern, components, p + 1, c + 1);
}

function sequences(alphabet, longest) {
  let level = [[]];
  const all = [[]];
  for (let length = 1; length <= longest; length += 1) {
    level = level.flatMap((head) => alphabet.map((item) => [...head, item]));
    all.push(...level);
  }
  return all;
}

function counted(list) {
  const counter = { reads: 0 };
  const proxy = new Proxy(list, {
    get(target, key, receiver) {
      counter.reads += 1;
      return Reflect.get(target, key, receiver);
    },
  });
  return { proxy, counter };
}

function readsOf(pattern, components) {
  const patternView = counted(pattern);
  const componentView = counted(components);
  const matched = patternMatchesComponents(patternView.proxy, componentView.proxy);
  return { matched, reads: patternView.counter.reads + componentView.counter.reads };
}

const stars = (count) => Array.from({ length: count }, () => "**");
const names = (count) => Array.from({ length: count }, () => "a");

function answerOf(world, client, command) {
  const { env } = world;
  const payload = { session_id: "sess-1", cwd: world.worktree, permission_mode: MODE[client], hook_event_name: "PreToolUse", tool_name: SHELL_TOOL[client], tool_input: { command }, tool_use_id: "call-1" };
  const ports = { account: env.home, home: env.home, exec: env.exec, now: () => env.clock.now, deadlineMs: 600_000, script: "/p/scripts/calmer.mjs", masker };
  return runHook({ client, event: "PreToolUse", payload, env: {}, ports });
}

test("the glob match gives the answer of the plain recursive match on every short pattern and path", () => {
  const patternTokens = ["**", "*", "a", "?", ".a", "[ab]"];
  const nameTokens = ["a", "b", ".a", "ab"];
  const names4 = sequences(nameTokens, 4);
  let compared = 0;
  for (const pattern of sequences(patternTokens, 4)) {
    for (const components of names4) {
      assert.equal(patternMatchesComponents(pattern, components), reference(pattern, components), `${pattern.join("/")} against ${components.join("/")}`);
      compared += 1;
    }
  }
  assert.ok(compared > 100_000);
});

test("the glob match reads a number of entries that is bounded by the product of the pattern length and the path length", () => {
  for (const [wildcards, length] of [[10, 10], [16, 10], [24, 12], [40, 10]]) {
    const { matched, reads } = readsOf([...stars(wildcards), "x"], names(length));
    assert.equal(matched, false);
    assert.ok(reads <= 24 * (wildcards + 2) * (length + 2), `${wildcards} wildcards over ${length} names read ${reads} entries`);
  }
});

test("the glob match grows no faster than linearly when the pattern or the path gets twice as long", () => {
  const readsAt = (wildcards, length) => readsOf([...stars(wildcards), "x"], names(length)).reads;
  for (const [wildcards, length] of [[8, 8], [12, 6], [6, 12]]) {
    const base = readsAt(wildcards, length);
    assert.ok(readsAt(wildcards * 2, length) <= base * 2.5, `${wildcards} to ${wildcards * 2} wildcards over ${length} names`);
    assert.ok(readsAt(wildcards, length * 2) <= base * 2.5, `${length} to ${length * 2} names under ${wildcards} wildcards`);
  }
});

test("a pattern of alternating wildcards and names over a failing path reads a bounded number of entries", () => {
  const alternating = (count) => Array.from({ length: count * 2 }, (_, i) => (i % 2 === 0 ? "**" : "a"));
  const { matched, reads } = readsOf([...alternating(20), "x"], names(12));
  assert.equal(matched, false);
  assert.ok(reads <= 24 * 42 * 14, `${reads} entries read`);
});

test("a long run of wildcard components over a short path matches without a search", () => {
  assert.equal(patternMatchesComponents([...stars(5000), "a"], names(3)), true);
  assert.equal(patternMatchesComponents([...stars(5000), "x"], names(3)), false);
});

const SHAPES = {
  "sixteen double stars and a name": `echo /${"**/".repeat(16)}x`,
  "twenty double stars and a name": `echo /${"**/".repeat(20)}x`,
  "double stars up to the text limit": `echo /${"**/".repeat(Math.floor((SHELL_TEXT_LIMIT - 60) / 3))}x`,
  "double stars between names up to the text limit": `echo /${"**/a/".repeat(Math.floor((SHELL_TEXT_LIMIT - 60) / 5))}x`,
  "two hundred single stars": `echo /${"*/".repeat(200)}x`,
  "single stars up to the text limit": `echo /${"*/".repeat(Math.floor((SHELL_TEXT_LIMIT - 60) / 2))}x`,
};

test("a word of wildcard components before a branch delete gets the answer of the plain branch delete on every client, inside the hook deadline", async (t) => {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  for (const client of CLIENTS) {
    const plain = await answerOf(world, client, BRANCH_DELETE);
    assert.equal(plain.d, "deny", client);
    for (const [name, word] of Object.entries(SHAPES)) {
      const started = Date.now();
      const hidden = await answerOf(world, client, `${word}; ${BRANCH_DELETE}`);
      const ms = Date.now() - started;
      assert.deepEqual(hidden, plain, `${client}: ${name}`);
      assert.ok(ms < DEFAULT_DEADLINE_MS, `${client}: ${name} answered in ${ms} ms`);
    }
  }
});
