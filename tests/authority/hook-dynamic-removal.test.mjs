import assert from "node:assert/strict";
import { test } from "node:test";
import { CLIENTS, allLocks, hookWorld, judgeCall } from "../launcher/lib/hook-world.mjs";

const OMP = Object.freeze({ client: "omp", session: Object.freeze({ client: "omp", id: "sess-O", agentKind: "main", parentId: null }) });
const SHELL_TOOL = Object.freeze({ claude: "Bash", codex: "Bash", omp: "bash" });
const ruleOf = (answer) => /^([a-z-]+):/.exec(answer.r ?? "")?.[1] ?? null;

const WORDS = ["$PWD", "${PWD}", '"$PWD"', "$(pwd)", '"$(pwd)"', "`pwd`", "$OLDPWD", "$SOMEVAR", "$SOMEVAR/sub", "../$(basename $PWD)"];

const REMOVING = (word) => [
  `git rm -r ${word}`,
  `git rm -rf ${word}`,
  `git rm -f -r ${word}`,
  `git worktree remove ${word}`,
  `git worktree remove --force ${word}`,
  `git worktree move ${word} /tmp/zz-none`,
  `git worktree move /tmp/zz-none ${word}`,
  `setfacl -R -m u:x:rwx ${word}`,
  `setfacl -R -b ${word}`,
  `chflags -R nouchg ${word}`,
  `chgrp -R x ${word}`,
  `trash-put ${word}`,
  `shred -u ${word}`,
];

const ALIAS_WORDS = ["$PWD", '"$(pwd)"'];

const ALIASED = (word) => [
  `grm -rf ${word}`,
  `srm -r ${word}`,
  `gmv ${word} /tmp/zz-none`,
  `gfind ${word} -delete`,
  `gchown -R x ${word}`,
  `gchmod -R 000 ${word}`,
  `gcp -r x ${word}`,
  `grmdir ${word}`,
  `gunlink ${word}`,
  `rmtrash ${word}`,
  `gtrash ${word}`,
  `gio trash ${word}`,
  `gio remove ${word}`,
  `gio move ${word} /tmp/zz-none`,
  `/usr/bin/trash-put ${word}`,
];

const FORMS = [
  'git -C "$PWD" rm -r .',
  "git -C $SOMEVAR rm -r .",
  "git -C $SOMEVAR worktree remove .",
  "git --no-pager -C $SOMEVAR rm -r .",
  "d=$PWD; git rm -r $d",
  "d=$PWD; git worktree remove $d",
  "sudo git rm -r $PWD",
  "env X=1 git worktree remove $PWD",
  "bash -c 'git rm -r $PWD'",
  "eval 'git worktree remove $PWD'",
  "git worktree remove $(git rev-parse --show-toplevel)",
  "cd sub && git rm -r $OLDPWD",
  "sudo setfacl -R -b $PWD",
  "env X=1 chgrp -R x $PWD",
  "gchgrp -R x $PWD",
  "gshred -u $PWD",
];

const ALLOWED = [
  "git status",
  "gh pr list",
  "timeout --bogus 5 git status",
  "ls",
  "npm test",
  "git rm -r sub",
  "git rm file.txt",
  "git rm $FILE",
  'git rm "$FILE"',
  "git rm -r --cached $PWD",
  "git rm -n -r $PWD",
  "git rm -r --dry-run $SOMEVAR",
  "git worktree list",
  "git worktree prune",
  "git worktree add $SOMEVAR -b nb",
  "setfacl -m u:x:rwx $PWD",
  "setfacl -R -m u:x:rwx /tmp/zz-none",
  "echo $PWD",
  "ls $PWD",
  "git log $SOMEVAR..",
  "chgrp x $PWD",
  "chgrp -R x /tmp/zz-none",
  "trash-put file.txt",
  "shred -u file.txt",
  "gmv file.txt $SOMEVAR",
  "gcp -r x /tmp/zz-none",
];

for (const { client, session } of [...CLIENTS, OMP]) {
  const judged = (world, command) => judgeCall(world, client, { tool: SHELL_TOOL[client], input: { command } }, { session });

  const heldLikeTheRoot = async (world, commands) => {
    const named = await judged(world, `git rm -r ${world.worktree}`);
    assert.notEqual(named.d, "allow", `${client}: the call that names the root must be held: ${named.r}`);
    const misses = [];
    for (const command of commands) {
      const got = await judged(world, command);
      if (got.d !== named.d || ruleOf(got) !== ruleOf(named)) misses.push(`${command}: ${got.d} ${got.r}`);
    }
    assert.deepEqual(misses, [], `${client}: every call must be held like the call that names the root`);
  };

  test(`a word that carries a variable or a command substitution next to a git removal of tracked files, a git worktree change or a recursive ACL change is held while a worktree is leased, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session, permissions: allLocks("never") });
    await heldLikeTheRoot(world, [...WORDS.flatMap(REMOVING), ...ALIAS_WORDS.flatMap(ALIASED)]);
  });

  test(`a global git option, a wrapper, a variable set before the call or a quoted script that carries such a word is held, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session, permissions: allLocks("never") });
    await heldLikeTheRoot(world, FORMS);
  });

  test(`calls that remove nothing leased stay allowed next to a variable, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session, permissions: allLocks("never") });
    const misses = [];
    for (const command of ALLOWED) {
      const got = await judged(world, command);
      if (got.d !== "allow") misses.push(`${command}: ${got.d} ${got.r}`);
    }
    assert.deepEqual(misses, [], `${client}: no call may be held`);
  });

  test(`the same calls pass when no worktree is leased and none is named as main, on ${client}`, async (t) => {
    const world = await hookWorld(t, { session, permissions: allLocks("never") });
    const ports = { worktreeRoots: Object.freeze({ leased: [], main: null }) };
    const misses = [];
    for (const command of [...WORDS.slice(0, 4).flatMap(REMOVING), ...ALIAS_WORDS.flatMap(ALIASED)]) {
      const got = await judgeCall(world, client, { tool: SHELL_TOOL[client], input: { command } }, { session, ports });
      if (got.d !== "allow") misses.push(`${command}: ${got.d} ${got.r}`);
    }
    assert.deepEqual(misses, [], `${client}: nothing is leased, so no call may be held`);
  });
}
