import assert from "node:assert/strict";
import { test } from "node:test";
import { mismatches } from "./lib/judge-kit.mjs";

const AMBIGUOUS_ABBREVIATIONS = [
  "git commit --no -m x",
  "git commit --no-ver -m x",
  "git merge --no-veri x",
  "git rebase --no-ver main",
  "git pull --no-v origin main",
  "git push --no-v",
  "git commit --allow-em -m x",
  "git push --for origin feature",
  "git push --fo origin feature",
];

const CALLS_WITHOUT_A_DENIED_OPTION = ["git status", "git log --oneline", "git diff --stat"];

test("an ambiguous abbreviation of a denied git option is denied for every authority and client, so the table does not depend on the git version", async () => {
  assert.deepEqual(await mismatches(AMBIGUOUS_ABBREVIATIONS, "deny"), []);
});

test("calls that name no denied option still pass for every authority and client", async () => {
  assert.deepEqual(await mismatches(CALLS_WITHOUT_A_DENIED_OPTION, "pass"), []);
});
