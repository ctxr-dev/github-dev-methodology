import assert from "node:assert/strict";
import { test } from "node:test";
import { scanCommits } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/push-scan.mjs";
import { collapseHits } from "../../plugins/calmer/skills/calmer/scripts/core/contribute/scan-dedup.mjs";
import { DISCLOSURE, contribution } from "./lib/checks-world.mjs";

const tokenOf = (n = 0) => ["ghp", "_", String(10 + n), "cdefghijklmnopqrstuvwxyz0123456789"].join("");
const TOKEN = tokenOf();

const RULES = Object.freeze({
  loud: { rule: "alpha/loud", label: "loud kind", tier: 2, grow: [0, 0] },
  plain: { rule: "beta/plain", label: "plain kind", tier: 1, grow: [0, 0] },
  early: { rule: "alpha/early", label: "early kind", tier: 1, grow: [0, 0] },
  wide: { rule: "gamma/wide", label: "wide kind", tier: 2, grow: [-4, 4] },
});

function maskerOf(names) {
  const masker = {
    mask: async (text) => text,
    scan: async (text) => {
      const hits = [];
      for (let at = text.indexOf("ghp_"); at >= 0; at = text.indexOf("ghp_", at + 1)) {
        const line = text.slice(0, at).split("\n").length;
        for (const name of names) {
          const { rule, label, tier, grow } = RULES[name];
          const start = Math.max(at + grow[0], text.lastIndexOf("\n", at) + 1);
          const end = at + 40 + grow[1];
          hits.push({ rule, label, tier, start, end, line, length: end - start });
        }
      }
      return { hits, complete: true, mode: "full", warnings: [] };
    },
  };
  return masker;
}

const scan = (c, masker, shas) => scanCommits({ exec: c.exec, masker, worktree: c.worktree, commits: shas.map((sha) => ({ sha })) });

test("two rules that hit one token in a commit message give one line named by the lower tier", async (t) => {
  const c = contribution(t);
  const lines = await scan(c, maskerOf(["loud", "plain"]), [c.commit({ message: `fix: a thing ${TOKEN}\n\n${DISCLOSURE}` })]);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^A commit message holds what looks like a secret \(plain kind, commit [0-9a-f]{7}, line 1\)\./);
});

test("two rules that hit one token on a diff line give one line named by the lower rule id on a tie", async (t) => {
  const c = contribution(t);
  const lines = await scan(c, maskerOf(["plain", "early"]), [c.commit({ file: "docs/notes.txt", text: `key = ${TOKEN}\n` })]);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^The diff holds what looks like a secret \(early kind, in docs\/notes\.txt, commit [0-9a-f]{7}, line 1\)\./);
});

test("a hit that only overlaps the token with a wider span still gives one line", async (t) => {
  const c = contribution(t);
  const lines = await scan(c, maskerOf(["wide", "plain"]), [c.commit({ file: "docs/notes.txt", text: `key = ${TOKEN}\n` })]);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /\(plain kind, in docs\/notes\.txt,/);
});

test("two different tokens on one line stay two secrets", async (t) => {
  const c = contribution(t);
  const lines = await scan(c, maskerOf(["loud", "plain"]), [c.commit({ file: "docs/notes.txt", text: `key = ${TOKEN} ${tokenOf(1)}\n` })]);
  assert.equal(lines.length, 2);
});

test("the five-line cap counts secrets, not hits", async (t) => {
  const c = contribution(t);
  const text = Array.from({ length: 7 }, (_, at) => `key${at} = ${tokenOf(at)}`).join("\n");
  const lines = await scan(c, maskerOf(["loud", "plain", "early"]), [c.commit({ file: "keys.txt", text: `${text}\n` })]);
  assert.equal(lines.length, 6);
  assert.equal(lines.at(-1), "And 2 more.");
});

test("hits that only touch end to end are two secrets", () => {
  const hit = (rule, start, end) => ({ rule, label: rule, tier: 1, start, end, line: 1, length: end - start });
  assert.equal(collapseHits([hit("a/one", 0, 10), hit("b/two", 10, 20)]).length, 2);
  assert.equal(collapseHits([hit("a/one", 0, 11), hit("b/two", 10, 20)]).length, 1);
});

test("a collapsed secret spans every hit that joined it", () => {
  const hit = (rule, tier, start, end) => ({ rule, label: rule, tier, start, end, line: 1, length: end - start });
  const [secret] = collapseHits([hit("b/low", 1, 8, 30), hit("a/high", 2, 4, 20)]);
  assert.deepEqual([secret.rule, secret.start, secret.end, secret.length], ["b/low", 4, 30, 26]);
});
