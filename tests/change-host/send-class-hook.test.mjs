import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { guardPatterns } from "../../plugins/calmer/skills/calmer/scripts/providers/github/guard/index.mjs";
import { asked, sendOf } from "../authority/lib/send-kit.mjs";
import { hookWorld, judge } from "../launcher/lib/hook-world.mjs";
import { SEED } from "../seams/lib/masker.mjs";

const ruleOf = (answer) => /^([a-z0-9-]+):/.exec(answer.r ?? "")?.[1] ?? null;

async function seededWorld(t) {
  const world = await hookWorld(t);
  writeFileSync(join(world.worktree, "t.txt"), `note ${SEED}\n`);
  writeFileSync(join(world.worktree, "clean.txt"), "clean\n");
  return world;
}

const SECRET_SENDS = [
  ["a gist made from a file", "gh gist create t.txt"],
  ["a public gist made from a file", "gh gist create --public t.txt"],
  ["a gist edited with an added file", "gh gist edit abc --add t.txt"],
  ["a release made with notes", `gh release create v1 -n ${SEED}`],
  ["a release made with a title", `gh release create v1 -t ${SEED}`],
  ["a release made with a file asset", "gh release create v1 t.txt"],
  ["a release asset upload", "gh release upload v1 t.txt"],
  ["a release edited with notes", `gh release edit v1 -n ${SEED}`],
  ["a release edited with a notes file", "gh release edit v1 -F t.txt"],
];

test("a seeded token in a gist or a release send is denied by the outbound scan, ahead of the release ask", async (t) => {
  const world = await seededWorld(t);
  for (const [label, command] of SECRET_SENDS) {
    const answer = await judge(world, "claude", command);
    assert.equal(answer.d, "deny", `${label}: ${answer.r}`);
    assert.equal(ruleOf(answer), "send-secret", `${label}: ${answer.r}`);
    assert.ok(!String(answer.r).includes(SEED), label);
  }
});

test("the same sends are denied on Codex, where the release ask is already a deny", async (t) => {
  const world = await seededWorld(t);
  for (const [label, command] of [SECRET_SENDS[0], SECRET_SENDS[3], SECRET_SENDS[6]]) {
    const answer = await judge(world, "codex", command);
    assert.equal(answer.d, "deny", `${label}: ${answer.r}`);
    assert.equal(ruleOf(answer), "send-secret", `${label}: ${answer.r}`);
  }
});

test("clean text in the same sends keeps its own answer: a gist is allowed and a release still asks", async (t) => {
  const world = await seededWorld(t);
  for (const command of ["gh gist create clean.txt", "gh gist edit abc clean.txt"]) {
    const answer = await judge(world, "claude", command);
    assert.equal(answer.d, "allow", `${command}: ${answer.r}`);
  }
  for (const command of ["gh release create v1 clean.txt", "gh release upload v1 clean.txt", "gh release edit v1 -n hello"]) {
    const answer = await judge(world, "claude", command);
    assert.equal(answer.d, "ask", `${command}: ${answer.r}`);
    assert.equal(ruleOf(answer), "ask-gh-release", `${command}: ${answer.r}`);
  }
});

test("a gist or a release that is read, listed or downloaded sends no text and is not stopped", async (t) => {
  const world = await seededWorld(t);
  for (const command of ["gh gist view abc", "gh gist list", "gh release list", "gh release view v1", "gh release download v1"]) {
    const answer = await judge(world, "claude", command);
    assert.equal(answer.d, "allow", `${command}: ${answer.r}`);
  }
});

test("each gist and release write is scanned under the row of its own verb, never under the unlisted-gh fallback", async () => {
  const forms = [
    ["gh gist create f.txt", "gh-gist-create"],
    ["gh gist edit abc --add f.txt", "gh-gist-edit"],
    ["gh release create v1 --notes hi", "gh-release-create"],
    ["gh release edit v1 -n hi", "gh-release-edit"],
    ["gh release upload v1 f.txt", "gh-release-upload"],
  ];
  for (const [command, id] of forms) {
    const { requests } = await sendOf(command, { extra: { patterns: guardPatterns() } });
    assert.deepEqual(asked(requests), [{ class: "gh-text", id }], command);
  }
});
