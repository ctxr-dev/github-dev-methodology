import assert from "node:assert/strict";
import { test } from "node:test";
import { REASON_MAX } from "../../plugins/calmer/skills/calmer/scripts/core/launcher-contract.mjs";
import { pinCovers, rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-ref.mjs";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";

const TIP = "1".repeat(40);
const OLDER = "2".repeat(40);
const DESCENDANT = "3".repeat(40);
const OTHER = "4".repeat(40);
const TERMINAL = /If you really want it, run the same command yourself in a terminal\.$/;
const pinRef = (branch, tip, utc = "20261123T101530Z") => `refs/calmer/pruned/${branch}/${utc}-${tip.slice(0, 7)}`;
const pin = (branch, tip) => ({ ref: pinRef(branch, tip), value: tip });

function world({ tips = { b: TIP }, leases = { b: "active" }, unpushed = ["b"], pins = [], values = {}, ancestors = [] } = {}) {
  const calls = [];
  const facts = {
    tip: (ref) => tips[ref.replace("refs/heads/", "")] ?? null,
    resolve: (value) => values[value] ?? tips[value.replace("refs/heads/", "")] ?? null,
    exists: (ref) => pins.some((entry) => entry.ref === ref),
    pins: () => pins,
    isAncestor: (older, newer) => older === newer || ancestors.some(([a, b]) => a === older && b === newer),
    leaseState: (branch) => leases[branch] ?? null,
    unpushed: (branch) => unpushed.includes(branch),
    branches: () => Object.keys(tips),
  };
  return { calls, refFacts: (dirs) => (calls.push(dirs), facts) };
}

const find = (id) => rows.find((row) => row.id === id);
const run = (text, context, id) => {
  const hits = unwrap(text, {}).units.flatMap((unit) => (id === undefined ? rows : [find(id)]).map((row) => row.match(unit, context))).filter((hit) => hit !== null);
  return hits.find((hit) => hit.decision === "deny") ?? hits[0] ?? null;
};
const decisionOf = (text, context, id) => run(text, context, id)?.decision ?? null;

test("the module exports the three rows of the leased ref-write family", () => {
  assert.deepEqual(rows.map((row) => row.id), ["leased-ref-write", "leased-ref-pins", "update-ref-stdin"]);
  for (const row of rows) assert.equal(typeof row.match, "function");
});

test("every form of the table is denied against a leased branch with no saved tip", () => {
  const forms = [
    "git branch -D b", "git branch -d -f b", "git branch -df b", "git branch -fd b", "git branch --delete --force b", "git branch --delete --forc b", "git branch --delete -f b", "git branch -d --force b",
    "git branch --del --force b", "git branch --delete --for b", "git branch -D x b", "git -C /w branch -D b", "git branch -f b abc", "git branch -M a b", "git branch -C a b", "git branch --copy --force a b",
    "git branch --delete-merged origin/trunk", "git update-ref -d refs/heads/b", "git update-ref refs/heads/b abc", "git symbolic-ref refs/heads/b refs/heads/a", "git push . :b", "git push . abc:b", "git fetch origin +x:b",
  ];
  for (const text of forms) {
    const hit = run(text, world({ tips: { b: TIP, a: OTHER, x: OTHER }, leases: { b: "active" }, values: { abc: OTHER } }));
    assert.equal(hit?.decision, "deny", text);
    assert.equal(hit.rule, "leased-ref-write", text);
    assert.equal(hit.mapped, true, text);
  }
});

test("the reason says that there is no saved copy, names calmer cleanup and echoes nothing of the call", () => {
  const hit = run("git branch -D zz-marker-branch ; echo ghp_abcdefghijklmnopqrstuvwxyz0123456789", world({ tips: { "zz-marker-branch": TIP }, leases: { "zz-marker-branch": "active" } }));
  assert.equal(hit.decision, "deny");
  assert.match(hit.reason, /^leased-ref-write: Changing this branch is blocked: the branch has no saved copy of its latest commit/);
  assert.match(hit.reason, /Run calmer cleanup: it saves the commit first and then deletes the branch\./);
  assert.match(hit.reason, TERMINAL);
  for (const marker of ["zz-marker-branch", "ghp_", "echo", "git branch"]) assert.equal(hit.reason.includes(marker), false, marker);
});

test("the decision is the same on every client because no row reads the client", () => {
  const context = world();
  for (const client of ["codex", "claude", "omp", undefined]) assert.equal(decisionOf("git branch -D b", { ...context, client }), "deny", String(client));
});

test("a branch that is not leased, git branch -d and a rename onto an unused name pass", () => {
  const unleased = world({ tips: { b: TIP }, leases: {}, unpushed: [] });
  for (const text of ["git branch -D b", "git branch -f b abc", "git update-ref -d refs/heads/b", "git push . :b", "git branch -M a b"]) assert.equal(decisionOf(text, unleased), null, text);
  const leased = world({ tips: { b: TIP }, leases: { b: "active" } });
  for (const text of ["git branch -d b", "git branch --delete b", "git branch -m b c", "git branch --move b c", "git branch c b", "git branch -c b c", "git branch -D nosuch"]) assert.equal(decisionOf(text, leased), null, text);
});

test("a branch is leased while its lease is not released or while it holds a commit that no remote has", () => {
  const states = [
    { name: "a live lease", leases: { b: "active" }, unpushed: [], expected: "deny" },
    { name: "a pruning lease", leases: { b: "pruning" }, unpushed: [], expected: "deny" },
    { name: "a released lease with a local commit", leases: { b: "released" }, unpushed: ["b"], expected: "deny" },
    { name: "no lease and a local commit", leases: {}, unpushed: ["b"], expected: "deny" },
    { name: "a released lease with every commit on a remote", leases: { b: "released" }, unpushed: [], expected: null },
    { name: "no lease and every commit on a remote", leases: {}, unpushed: [], expected: null },
  ];
  for (const state of states) assert.equal(decisionOf("git branch -D b", world({ leases: state.leases, unpushed: state.unpushed })), state.expected, state.name);
});

test("only the pin of this tip and of this name counts", () => {
  assert.equal(decisionOf("git branch -D b", world({ pins: [pin("b", TIP)] })), null);
  assert.equal(decisionOf("git branch -D b", world({ pins: [pin("b", OLDER)] })), "deny");
  assert.equal(decisionOf("git branch -D a/b", world({ tips: { "a/b": TIP }, leases: { "a/b": "active" }, pins: [pin("a", TIP)] })), "deny");
  assert.equal(decisionOf("git branch -D a", world({ tips: { a: TIP }, leases: { a: "active" }, pins: [pin("a/b", TIP)] })), "deny");
  assert.equal(decisionOf("git branch -D a/b", world({ tips: { "a/b": TIP }, leases: { "a/b": "active" }, pins: [pin("a/b", TIP)] })), null);
});

test("pinCovers reads the exact name, the exact tip and the sha7 of the pin id", () => {
  assert.equal(pinCovers([pin("b", TIP)], "b", TIP), true);
  assert.equal(pinCovers([{ ref: pinRef("b", TIP), value: OLDER }], "b", TIP), false);
  assert.equal(pinCovers([{ ref: "refs/calmer/pruned/b/20261123T101530Z-abcdefg", value: TIP }], "b", TIP), false);
  assert.equal(pinCovers([{ ref: "refs/calmer/pruned/b/x/20261123T101530Z-1111111", value: TIP }], "b", TIP), false);
  assert.equal(pinCovers([{ ref: "refs/calmer/pruned/b/-1111111", value: TIP }], "b", TIP), false);
  assert.equal(pinCovers([{ ref: "refs/calmer/pruned/b/", value: TIP }], "b", TIP), false);
  assert.equal(pinCovers([{ ref: "refs/other/b/20261123T101530Z-1111111", value: TIP }], "b", TIP), false);
  assert.equal(pinCovers([], "b", TIP), false);
});

test("a move to a descendant of the tip passes and any other move is denied", () => {
  const context = world({ values: { descendant: DESCENDANT, other: OTHER }, ancestors: [[TIP, DESCENDANT]] });
  for (const text of ["git update-ref refs/heads/b descendant", "git branch -f b descendant", "git push . descendant:b", "git update-ref refs/heads/b descendant old"]) assert.equal(decisionOf(text, context), null, text);
  for (const text of ["git update-ref refs/heads/b other", "git branch -f b other", "git push . +other:b", "git update-ref refs/heads/b unknown-name", 'git update-ref refs/heads/b "$(git rev-parse HEAD)"', "git branch -f b $X"]) assert.equal(decisionOf(text, context), "deny", text);
});

test("a rename moves the tip and only an existing leased target is overwritten", () => {
  const context = world({ tips: { a: DESCENDANT, b: TIP, c: OTHER }, leases: { b: "active", c: "active" }, ancestors: [[TIP, DESCENDANT]] });
  assert.equal(decisionOf("git branch -m b c", context), null);
  assert.equal(decisionOf("git branch -M b c", context), "deny");
  assert.equal(decisionOf("git branch -M b d", context), null);
  assert.equal(decisionOf("git branch -C b c", context), "deny");
  assert.equal(decisionOf("git branch -c b d", context), null);
  assert.equal(decisionOf("git branch -M a b", context), null);
  assert.equal(decisionOf("git branch -M c b", context), "deny");
});

test("a fetch has no value before it runs and needs the pin of the tip of the branch", () => {
  assert.equal(decisionOf("git fetch origin +x:b", world({ ancestors: [[TIP, DESCENDANT]], values: { x: DESCENDANT } })), "deny");
  assert.equal(decisionOf("git fetch origin +x:b", world({ pins: [pin("b", TIP)] })), null);
  assert.equal(decisionOf("git fetch origin +x:b", world({ pins: [pin("b", OLDER)] })), "deny");
  assert.equal(decisionOf("git fetch origin x:b", world()), null);
});

test("deleting an existing pin, moving it or deleting a name under the pin folder is denied and creating one passes", () => {
  const existing = pinRef("b", TIP);
  const context = world({ pins: [pin("b", TIP)], values: { fresh: OTHER } });
  for (const text of [`git update-ref -d ${existing}`, `git update-ref ${existing} fresh`, `git push . :${existing}`, `git symbolic-ref -d ${existing}`, `git update-ref -d ${existing} ${TIP}`, `git update-ref -d ${pinRef("zz", OTHER)}`]) {
    const hit = run(text, context);
    assert.equal(hit?.decision, "deny", text);
    assert.equal(hit.rule, "leased-ref-pins", text);
    assert.equal(hit.mapped, true, text);
    assert.match(hit.reason, /^leased-ref-pins: Removing or moving a saved copy of a branch is blocked: saved copies are the way back to deleted work/);
    assert.match(hit.reason, TERMINAL);
  }
  const created = `git update-ref ${pinRef("c", OTHER)} ${OTHER}`;
  assert.equal(decisionOf(created, context), null);
  assert.equal(decisionOf(`${created} 0000000000000000000000000000000000000000`, context), null);
  assert.equal(decisionOf("git update-ref -d refs/calmer/pruned-x/b/1-2", context), null);
  assert.equal(decisionOf("git update-ref -d refs/calmer/other/b", context), null);
});

test("a delete under the pin folder reads no fact and the pin row never reads the lease state of a branch", () => {
  const context = world({ leases: {}, unpushed: [], pins: [pin("b", TIP)] });
  const hit = run(`git update-ref -d ${pinRef("b", TIP)}`, context);
  assert.equal(hit.rule, "leased-ref-pins");
  assert.deepEqual(context.calls, []);
});

test("git update-ref --stdin asks with the action that the client mapping needs and a plain update-ref still follows the row", () => {
  const context = world({ values: { abc: OTHER } });
  const asked = run("git update-ref --stdin", context);
  assert.deepEqual([asked.decision, asked.rule], ["ask", "update-ref-stdin"]);
  assert.equal(asked.action, "write the branch references that its input lists");
  assert.equal(asked.mapped, undefined);
  assert.match(asked.reason, /^update-ref-stdin: Write the branch references that its input lists\? Calmer cannot read that input before the command runs/);
  assert.match(asked.reason, /Continue\?$/);
  assert.equal(decisionOf("git update-ref --stdin -z", context, "update-ref-stdin"), "ask");
  assert.equal(decisionOf("git update-ref refs/heads/b abc", context, "update-ref-stdin"), null);
  assert.equal(decisionOf("git update-ref refs/heads/b abc", context), "deny");
  assert.deepEqual(context.calls, [[]]);
});

test("--delete-merged cannot name its targets, so every leased branch needs its saved tip", () => {
  const two = { tips: { b: TIP, c: OTHER }, leases: { b: "active", c: "active" } };
  assert.equal(decisionOf("git branch --delete-merged origin/trunk", world({ ...two, pins: [pin("b", TIP)] })), "deny");
  assert.equal(decisionOf("git branch --delete-merged origin/trunk", world({ ...two, pins: [pin("b", TIP), pin("c", OTHER)] })), null);
  assert.equal(decisionOf("git branch --delete-merged origin/trunk --dry-run", world(two)), null);
});

test("the rows run on every unit that unwrap finds and on every command of a segment list", () => {
  const context = world();
  for (const text of ["env FOO=1 git branch -D b", "bash -c 'git branch -D b'", "git status; git branch -D b", "./g branch -D b", "sh -c \"git -C /w branch -D b\"", "echo $(git branch -D b)"]) assert.equal(decisionOf(text, context), "deny", text);
});

test("a branch name or a directory that the shell builds is denied with the unreadable-word reason and names no part of the call", () => {
  const context = world({ tips: {}, leases: {} });
  for (const text of ["git branch -D $B", "git branch -D feat-*", "git update-ref -d $R", "git push . :$B", "git fetch origin +x:$B", "git -C $D branch -D b", 'git branch -D "$(git rev-parse HEAD)"', 'git branch -D "${B}"', 'git -C "$(pwd)" branch -D b']) {
    const hit = run(text, context, "leased-ref-write");
    assert.equal(hit?.decision, "deny", text);
    assert.equal(hit.mapped, true, text);
    assert.equal(hit.reason, "leased-ref-write: a word of this command is built by the shell, so Calmer cannot check it: write the word out, or put it in single quotes", text);
  }
  assert.deepEqual(context.calls, []);
});

test("a word that the shell builds where no target stands passes", () => {
  const context = world();
  for (const text of ["git fetch origin $S", "git branch --contains $SHA", "git branch -d $B", 'git branch -d "$B"', "git push origin :$B", 'git -C "$D" branch -d b', 'git -C "$D" status']) assert.equal(decisionOf(text, context), null, text);
});

test("a double-quoted variable is a plain operand: it names no branch, and a -C folder that it spells is handed over as written", () => {
  const context = world({ tips: { b: TIP }, leases: { b: "active" } });
  for (const text of ['git branch -D "$B"', 'git update-ref -d "$R"', 'git fetch origin "+x:$B"', 'git branch -M b "$B"']) assert.equal(decisionOf(text, context), null, text);
  for (const text of ['git branch -f b "$X"', 'git update-ref refs/heads/b "$V"', 'git branch -M "$A" b']) assert.equal(decisionOf(text, context), "deny", text);
  run('git -C "$D" branch -D b', context);
  assert.deepEqual(context.calls.at(-1), ["$D"]);
});

test("the -C directories of the call are handed to the facts", () => {
  const context = world();
  run("git -C /work/tree -C sub branch -D b", context);
  assert.deepEqual(context.calls.at(-1), ["/work/tree", "sub"]);
});

test("a call that touches no branch ref reads no fact", () => {
  const context = world();
  for (const text of ["git status", "git log", "git branch", "git branch -d b", "git commit -m x", "rm -rf node_modules"]) run(text, context);
  assert.deepEqual(context.calls, []);
});

test("facts that cannot be read ask with the action of their rule and never allow", () => {
  const broken = { refFacts: () => { throw new Error("git failed"); } };
  for (const context of [broken, {}, { refFacts: () => ({}) }]) {
    const hit = run("git branch -D b", context, "leased-ref-write");
    assert.deepEqual([hit.decision, hit.rule, hit.action], ["ask", "leased-ref-write", "change this branch"]);
    assert.equal(hit.reason, "leased-ref-write: Change this branch? Calmer could not check whether it holds work that is saved nowhere else. Continue?");
    assert.equal(hit.mapped, undefined);
  }
  const pinHit = run(`git update-ref ${pinRef("b", TIP)} ${TIP}`, broken, "leased-ref-pins");
  assert.deepEqual([pinHit.decision, pinHit.rule, pinHit.action], ["ask", "leased-ref-pins", "change a saved copy of a branch"]);
  assert.equal(pinHit.reason, "leased-ref-pins: Change a saved copy of a branch? Calmer could not check whether that copy already exists. Continue?");
});

test("the stated limits and the near misses pass even against a leased branch", () => {
  const context = world({ values: { main: OTHER }, tips: { b: TIP, main: OTHER } });
  const texts = ["rm -rf node_modules", "git pull --ff-only", "git merge --abort", "git merge --no-commit", "git rebase main b", "git rebase main", "git checkout -B b main", "git switch -C b main", "git reset --hard", "git reflog expire --all", "git gc --prune=now", "git update-ref HEAD main", "git update-ref heads/b main", "git branch -m b c", "git push origin :b", "git push --delete origin b", "git push . b", "git commit -m x", "git branch $F b"];
  for (const text of texts) assert.equal(decisionOf(text, context), null, text);
});

test("a unit with no shell call and a call with no git command give nothing", () => {
  for (const row of rows) {
    assert.equal(row.match({ call: null, kind: "interpreter-text" }, world()), null);
    assert.equal(row.match({ call: { segments: [{ commands: [] }] } }, world()), null);
    assert.equal(row.match({ call: { segments: [{}] } }, world()), null);
  }
});

test("a deny wins over an ask when one unit holds both", () => {
  const context = world();
  const hit = run("git update-ref --stdin; git branch -D b", context);
  assert.equal(hit.decision, "deny");
  assert.equal(decisionOf("git update-ref --stdin; git branch -D b", context, "update-ref-stdin"), "ask");
});

test("every reason of the rows fits the reason cap of the launcher", () => {
  const hits = [run("git branch -D b", world()), run("git branch -D $B", world()), run(`git update-ref -d ${pinRef("b", TIP)}`, world({ pins: [pin("b", TIP)] })), run("git update-ref --stdin", world()), run("git branch -D b", {}), run(`git update-ref ${pinRef("b", TIP)} ${TIP}`, {})];
  assert.deepEqual(hits.map((hit) => hit.rule), ["leased-ref-write", "leased-ref-write", "leased-ref-pins", "update-ref-stdin", "leased-ref-write", "leased-ref-pins"]);
  for (const hit of hits) assert.ok(hit.reason.length <= REASON_MAX, `${hit.rule} has ${hit.reason.length} characters`);
});

test("a write to a ref outside the branches never reads the lease of a branch with the same last name", () => {
  const context = world({ tips: { b: TIP, other: OTHER }, leases: { b: "active" } });
  assert.equal(decisionOf("git push . x:other :refs/notes/b", context), null);
  assert.equal(decisionOf("git update-ref refs/notes/b abc", context), null);
  assert.equal(decisionOf("git push . x:other :b", context), "deny");
});

test("the strictest finding of the commands of one call wins, in either order", () => {
  const inner = world({ tips: { b: TIP }, leases: { b: "active" } });
  const context = { refFacts: (dirs) => { if (dirs.includes("/bad")) throw new Error("unreadable"); return inner.refFacts(dirs); } };
  for (const text of ["git -C /bad branch -D b; git branch -D b", "git branch -D b; git -C /bad branch -D b"]) assert.equal(decisionOf(text, context, "leased-ref-write"), "deny", text);
  assert.equal(decisionOf("git -C /bad branch -D b", context, "leased-ref-write"), "ask");
});
