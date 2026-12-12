import assert from "node:assert/strict";
import { test } from "node:test";
import { CLIENTS, SOLO, judge, mismatches, mismatchesPerAuthority, withPermissions } from "./lib/hardening-kit.mjs";

const NEVER = { ...SOLO, permissions: withPermissions("never") };
const FORCE = "git push --force origin feature";
const MERGE = "gh pr merge 5";

const wrappedWith = (command) => [
  `env -S '-i ${command}'`,
  `env -S '-u X ${command}'`,
  `env -S '-a foo ${command}'`,
  `env -S '-C /tmp ${command}'`,
  `env -S '-i -u X -C /tmp ${command}'`,
  `env -S '-S "-i ${command}"'`,
  `env -S 'env -S "${command}"'`,
  `env -S '-u' X ${command}`,
  `env -S '-i' -u X ${command}`,
  `env -S 'FOO=1 ${command}'`,
  `env -S '-i FOO=1 ${command}'`,
  `env -S '${command.replaceAll(" ", "\\_")}'`,
  `env -S '${command}' -i`,
  `env --split-string='-i ${command}'`,
  `env --split-s='-i ${command}'`,
  `env -iS '${command}'`,
  `env -S 'FOO=\${A} ${command}'`,
  `env -a x ${command}`,
  `env --argv0 x ${command}`,
  `env --argv x ${command}`,
  `env --default-signal ${command}`,
  `env --default-signal=PIPE ${command}`,
  `env --ignore-signal ${command}`,
  `env --block-signal ${command}`,
  `env --unse FOO ${command}`,
  `env --chd /tmp ${command}`,
  `env - ${command}`,
  `env -i - ${command}`,
  `env 'a b=c' ${command}`,
  `env ./x=y ${command}`,
  `env a-b=c ${command}`,
  `env =x ${command}`,
  `env 'FOO=bar' ${command}`,
  `env "FOO=bar" ${command}`,
];

test("R2-AU-11: env options inside the -S string, and the env options that the plain form skips, no longer hide a force push", async () => {
  assert.deepEqual(await mismatchesPerAuthority(wrappedWith(FORCE), "deny", SOLO), []);
});

test("R2-AU-11: the same forms no longer hide a merge when merging is never allowed", async () => {
  assert.deepEqual(await mismatches(wrappedWith(MERGE), "deny", NEVER), []);
});

test("R2-AU-11: a dynamic word in the -S string keeps the known words judged", async () => {
  const calls = ["env -S 'git push --force origin ${B}'", "env -S '-i git push --force origin $B'", "env -S 'git push --force \"${B}\"'"];
  assert.deepEqual(await mismatchesPerAuthority(calls, "deny", SOLO), []);
});

test("R2-AU-11: a program that only a variable names cannot be judged and asks", async () => {
  const calls = ["env -S '${A} push --force origin feature'", "env -S '-i ${A}'", 'env -S "$X"', "env -S '$A git push'", "env -S 'x${A}y'"];
  assert.deepEqual(await mismatchesPerAuthority(calls, "ask", SOLO), []);
  const result = await judge("env -S '${A} push --force origin feature'", { ...SOLO, client: CLIENTS[0] });
  assert.equal(result.rule, "variable-command");
});

test("R2-AU-11: a -S chain deeper than the scan cap asks and never allows", async () => {
  const call = `env ${"-S ".repeat(12)}'${FORCE}'`;
  assert.deepEqual(await mismatchesPerAuthority([call], "ask", SOLO), []);
  assert.deepEqual(await mismatchesPerAuthority([`env ${"-S ".repeat(3)}'${FORCE}'`], "deny", SOLO), []);
});

test("R2-AU-11: wrapped forms that run nothing risky still pass", async () => {
  const calls = [
    "env -S 'echo hi'", "env -S 'FOO=1 echo hi'", "env -S ''", "env -S -i", "env -i", "env - echo hi", "env 'a b=c' echo hi", "env -a x echo hi", "env --default-signal echo hi",
    "env -S 'git status'", "env -S 'FOO=1 git status'", "env -S 'gh pr view 5'", "env -S 'echo \"unbalanced'", "env --unse FOO echo hi", "env -S '-i echo hi'", "env FOO=1 git status",
    "env -S '#git push --force origin feature'", "env -S 'echo a #git push --force origin feature'", "env -S 'echo a#git'",
  ];
  assert.deepEqual(await mismatches(calls, "pass", SOLO), []);
});
