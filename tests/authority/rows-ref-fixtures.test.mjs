import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { commitAll, gitIn, makeRepo } from "../seams/lib/repo.mjs";
import { tmpDir } from "../seams/lib/tmp.mjs";
import { gitRefFacts } from "../../plugins/calmer/skills/calmer/scripts/core/authority/ref-facts.mjs";
import { rows } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-ref.mjs";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";

const UTC = "20261123T101530Z";
const git = (args, cwd) => {
  const done = spawnSync("git", args, { cwd, encoding: "utf8" });
  return { status: done.status, stdout: done.stdout ?? "" };
};

function fixture(t) {
  const root = makeRepo(t, { "base.txt": "base\n" });
  const origin = tmpDir(t, "ref-origin-");
  gitIn(origin, "init", "-q", "--bare");
  gitIn(root, "remote", "add", "origin", origin);
  gitIn(root, "push", "-q", "origin", "main");
  const tipOf = (name) => gitIn(root, "rev-parse", name);
  const commitOn = (branch, file) => {
    gitIn(root, "checkout", "-q", branch);
    writeFileSync(join(root, file), file);
    return commitAll(root, `work ${file}`);
  };
  gitIn(root, "branch", "feat");
  commitOn("feat", "feat.txt");
  gitIn(root, "branch", "ahead");
  commitOn("ahead", "ahead.txt");
  gitIn(root, "branch", "other", "main");
  commitOn("other", "other.txt");
  gitIn(root, "push", "-q", "origin", "other");
  gitIn(root, "checkout", "-q", "main");
  return { root, tipOf, commitOn, pin: (branch, tip) => gitIn(root, "update-ref", `refs/calmer/pruned/${branch}/${UTC}-${tip.slice(0, 7)}`, tip) };
}

const contextFor = (cwd, leases = {}) => ({ cwd, refFacts: gitRefFacts({ git, cwd, leaseState: (branch) => leases[branch] ?? null }) });
const judge = (text, context, id) => {
  const hits = unwrap(text, {}).units.flatMap((unit) => rows.filter((row) => id === undefined || row.id === id).map((row) => row.match(unit, context))).filter((hit) => hit !== null);
  return hits.find((hit) => hit.decision === "deny") ?? hits[0] ?? null;
};
const outcomes = (texts, context) => texts.map((text) => [text, judge(text, context)?.decision ?? null]);

test("a live lease on an unpushed branch denies every write of the table", (t) => {
  const { root } = fixture(t);
  const context = contextFor(root, { feat: "active" });
  const forms = [
    "git branch -D feat", "git branch -d -f feat", "git branch -df feat", "git branch -fd feat", "git branch --delete --force feat", "git branch --delete --forc feat", "git branch --delete -f feat", "git branch -d --force feat",
    "git branch --del --force feat", "git branch -f feat main", "git branch -M other feat", "git branch -C other feat", "git branch --copy --force other feat", "git branch --delete-merged origin/main",
    "git update-ref -d refs/heads/feat", "git update-ref refs/heads/feat main", "git symbolic-ref refs/heads/feat refs/heads/main", "git push . :feat", "git push . +main:feat", "git fetch . +main:feat", "git fetch origin +other:feat",
    "git fetch -f origin other:feat", "git fetch --force origin other:feat", "git pull origin +other:feat", "git pull -f origin other:feat", "git fetch origin '+refs/heads/*:refs/heads/*'", "git pull --force origin 'refs/heads/*:refs/heads/*'", "git push . '+refs/heads/*:refs/heads/*'",
  ];
  assert.deepEqual(outcomes(forms, context).filter(([, decision]) => decision !== "deny"), []);
});

test("a move to a descendant of the tip passes and the allowed forms pass next to the denied ones", (t) => {
  const { root } = fixture(t);
  const context = contextFor(root, { feat: "active" });
  const passing = ["git update-ref refs/heads/feat ahead", "git branch -f feat ahead", "git push . ahead:feat", "git symbolic-ref refs/heads/feat refs/heads/ahead", "git branch -M ahead feat", "git branch -d feat", "git branch -m feat feat2", "git branch feat3 main", "git rebase main feat", "git checkout -B feat main", "git branch -D nosuch"];
  assert.deepEqual(outcomes(passing, context).filter(([, decision]) => decision !== null), []);
  assert.equal(judge("git update-ref refs/heads/feat main", context).decision, "deny");
});

test("a pin of the tip lets the delete and the fetch through and creating the pin passes", (t) => {
  const { root, tipOf, pin } = fixture(t);
  const context = contextFor(root, { feat: "active" });
  const tip = tipOf("feat");
  assert.equal(judge("git branch -D feat", context).decision, "deny");
  assert.equal(judge(`git update-ref refs/calmer/pruned/feat/${UTC}-${tip.slice(0, 7)} ${tip}`, context), null);
  pin("feat", tip);
  assert.deepEqual(outcomes(["git branch -D feat", "git fetch origin +other:feat", "git fetch -f origin other:feat", "git pull origin +other:feat", "git update-ref -d refs/heads/feat", "git push . :feat"], context).map(([, decision]) => decision), [null, null, null, null, null, null]);
});

test("a pin of an older tip does not count after the branch moves on", (t) => {
  const { root, tipOf, pin, commitOn } = fixture(t);
  const context = contextFor(root, { feat: "active" });
  pin("feat", tipOf("feat"));
  commitOn("feat", "later.txt");
  gitIn(root, "checkout", "-q", "main");
  assert.equal(judge("git branch -D feat", context).decision, "deny");
  assert.equal(judge("git fetch origin +other:feat", context).decision, "deny");
});

test("a pin of a is not a pin of a/b and the pin of a/b is", (t) => {
  const { root, tipOf, pin } = fixture(t);
  const tip = tipOf("feat");
  gitIn(root, "branch", "a/b", tip);
  const context = contextFor(root, { "a/b": "active" });
  pin("a", tip);
  assert.equal(judge("git branch -D a/b", context).decision, "deny");
  pin("a/b", tip);
  assert.equal(judge("git branch -D a/b", context), null);
});

test("a released lease with a commit on no remote stays leased and one with every commit on a remote does not", (t) => {
  const { root } = fixture(t);
  const released = contextFor(root, { feat: "released", other: "released" });
  assert.equal(judge("git branch -D feat", released).decision, "deny");
  assert.equal(judge("git branch -D other", released), null);
  gitIn(root, "push", "-q", "origin", "feat");
  assert.equal(judge("git branch -D feat", released), null);
  assert.equal(judge("git branch -D feat", contextFor(root, { feat: "active" })).decision, "deny");
});

test("a branch with no lease and every commit on a remote is not leased", (t) => {
  const { root } = fixture(t);
  const context = contextFor(root);
  assert.deepEqual(outcomes(["git branch -D other", "git branch -f other main", "git update-ref -d refs/heads/other", "git push . :other"], context).map(([, decision]) => decision), [null, null, null, null]);
  assert.equal(judge("git branch -D feat", context).decision, "deny");
});

test("an existing pin can be neither deleted nor moved and a new one can be made", (t) => {
  const { root, tipOf, pin } = fixture(t);
  const context = contextFor(root, {});
  const tip = tipOf("feat");
  pin("feat", tip);
  const existing = `refs/calmer/pruned/feat/${UTC}-${tip.slice(0, 7)}`;
  for (const text of [`git update-ref -d ${existing}`, `git update-ref ${existing} main`, `git push . :${existing}`]) {
    const hit = judge(text, context);
    assert.deepEqual([hit?.decision, hit?.rule], ["deny", "leased-ref-pins"], text);
  }
  assert.equal(judge(`git update-ref refs/calmer/pruned/other/${UTC}-${tipOf("other").slice(0, 7)} ${tipOf("other")}`, context), null);
});

test("update-ref --stdin asks in a repository too", (t) => {
  const { root } = fixture(t);
  assert.equal(judge("git update-ref --stdin", contextFor(root, {}))?.decision, "ask");
});

test("a -C directory selects the repository that holds the branch and a folder that is no repository cannot be checked", (t) => {
  const { root } = fixture(t);
  const elsewhere = tmpDir(t, "ref-elsewhere-");
  const context = contextFor(elsewhere, { feat: "active" });
  assert.equal(judge(`git -C ${root} branch -D feat`, context).decision, "deny");
  const unchecked = judge("git branch -D feat", context);
  assert.deepEqual([unchecked.decision, unchecked.rule], ["ask", "leased-ref-write"]);
});

test("a git that cannot run is a fact that cannot be read and asks", (t) => {
  const { root } = fixture(t);
  const killed = { cwd: root, refFacts: gitRefFacts({ git: () => ({ status: null, stdout: "" }), cwd: root }) };
  assert.equal(judge("git branch -D feat", killed).decision, "ask");
  const failing = { cwd: root, refFacts: gitRefFacts({ git: () => ({ status: 128, stdout: "" }), cwd: root }) };
  assert.equal(judge("git branch -D feat", failing).decision, "ask");
});

test("a name that git does not know is a branch that does not exist and a name that looks like an option is never read as a commit", (t) => {
  const { root } = fixture(t);
  const context = contextFor(root, { feat: "active" });
  assert.equal(judge("git branch -D nosuch", context), null);
  assert.equal(judge("git update-ref -- refs/heads/feat --version", context).decision, "deny");
});

test("a double-quoted variable is a plain operand as the tokenizer states: it names no branch, and as a directory git cannot enter it", (t) => {
  const { root } = fixture(t);
  const context = contextFor(root, { feat: "active" });
  assert.equal(judge('git branch -D "$B"', context), null);
  assert.equal(judge('git branch -M other "$B"', context), null);
  const unchecked = judge('git -C "$D" branch -D feat', context);
  assert.deepEqual([unchecked.decision, unchecked.rule], ["ask", "leased-ref-write"]);
  assert.equal(judge('git -C "$D" status', context), null);
});
