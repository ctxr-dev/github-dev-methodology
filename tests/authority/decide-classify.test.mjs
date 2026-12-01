import assert from "node:assert/strict";
import { test } from "node:test";
import { classifier } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-classify.mjs";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";
import { contextOf, ports } from "./lib/decide-kit.mjs";

const FEATURE = { branch: "feat/x", defaultBranch: "main", leased: true, detached: false };
const unitOf = (text, index = 0) => unwrap(text, ports).units[index];
const classOf = (text, { hits = [], facts = FEATURE, extra = {} } = {}) => classifier(contextOf({ gitFacts: () => facts, ...extra }), hits)(unitOf(text));

test("the locks of a unit are the keys of the lock actions that it holds", async () => {
  assert.deepEqual((await classOf("git commit -m x")).locks, ["commit"]);
  assert.deepEqual((await classOf("gh pr merge 5 --auto")).locks, ["auto_merge"]);
  assert.deepEqual((await classOf("gh pr edit 5 --title x")).locks, ["pr"]);
  assert.deepEqual((await classOf("git status")).locks, []);
});

test("a push to the default branch holds the merge key as well and a push to another branch does not", async () => {
  assert.deepEqual((await classOf("git push origin main")).locks.sort(), ["merge", "push"]);
  assert.deepEqual((await classOf("git push origin HEAD:refs/heads/main")).locks.sort(), ["merge", "push"]);
  assert.deepEqual((await classOf("git push origin feat/x")).locks, ["push"]);
});

test("a push whose destination cannot be read holds the push key alone", async () => {
  for (const facts of [null, { branch: "feat/x" }, { defaultBranch: 5 }]) assert.deepEqual((await classOf("git push origin main", { facts })).locks, ["push"]);
  assert.deepEqual((await classOf("git push --all origin")).locks, ["push"]);
  assert.deepEqual((await classOf("git push")).locks, ["push"]);
  assert.deepEqual((await classOf("git push origin main", { extra: { gitFacts: () => { throw new Error("no git"); } } })).locks, ["push"]);
});

test("a unit is classified once and the facts are read once", async () => {
  let reads = 0;
  const classify = classifier(contextOf({ gitFacts: () => { reads += 1; return FEATURE; } }), []);
  const unit = unitOf("git push origin main");
  assert.equal(classify(unit), classify(unit));
  await classify(unit);
  assert.equal(reads, 1);
});

test("a protected path belongs to the unit of its hit, and a hit with no unit belongs to every unit", async () => {
  const [outer, inner] = unwrap("sh -c 'ls'", ports).units;
  const classify = classifier(contextOf(), [{ rule: "policy-files", decision: "ask", unit: inner.id }]);
  assert.equal((await classify(outer)).protectedPath, false);
  assert.equal((await classify(inner)).protectedPath, true);
  const everywhere = classifier(contextOf(), [{ rule: "policy-files", decision: "ask" }]);
  assert.equal((await everywhere(outer)).protectedPath, true);
  assert.equal((await classifier(contextOf(), [{ rule: "policy-files", decision: "ask", unit: null }])(inner)).protectedPath, true);
  assert.equal((await classOf("ls")).protectedPath, false);
});

test("a unit that holds no shell call has no lock and keeps its protected path", async () => {
  const text = { id: 3, kind: "interpreter-text", call: null, text: "os.system('git push origin main')" };
  const classes = await classifier(contextOf(), [{ rule: "protected-interpreter", decision: "ask", unit: 3 }])(text);
  assert.deepEqual(classes, { locks: [], protectedPath: true });
});
