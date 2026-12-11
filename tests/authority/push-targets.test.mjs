import assert from "node:assert/strict";
import { test } from "node:test";
import { readGitCommand } from "../../plugins/calmer/skills/calmer/scripts/core/authority/commands.mjs";
import { contributionPush } from "../../plugins/calmer/skills/calmer/scripts/core/authority/contribute-push.mjs";
import { pushDestination } from "../../plugins/calmer/skills/calmer/scripts/core/authority/lock-facts.mjs";
import { shippedTables } from "../../plugins/calmer/skills/calmer/scripts/core/authority/option-tables.mjs";
import { pushTransport } from "../../plugins/calmer/skills/calmer/scripts/core/authority/patterns-git.mjs";
import { pushTargets } from "../../plugins/calmer/skills/calmer/scripts/core/authority/push-targets.mjs";

const FACTS = { defaultBranch: "main", branch: "feat/x", detached: false };

function wordsOf(text) {
  let start = 0;
  return text.split(" ").map((value) => {
    const word = { value, raw: value, start, end: start + value.length, unreadable: false, quotedVariable: false, holdsLive: false };
    start += value.length + 1;
    return word;
  });
}

const commandOf = (text) => readGitCommand(wordsOf(text), shippedTables());
const targetsOf = (text) => pushTargets(commandOf(text));
const destinationOf = (text) => pushDestination(commandOf(text), FACTS);

test("a flat transport names its remote first and its refs after it", () => {
  assert.deepEqual(targetsOf("git send-pack origin feat/x"), { operands: ["origin", "feat/x"], readable: true });
  assert.deepEqual(targetsOf("git http-push https://example.test/r.git feat/x main"), { operands: ["https://example.test/r.git", "feat/x", "main"], readable: true });
  assert.deepEqual(targetsOf("git push origin feat/x"), { operands: ["origin", "feat/x"], readable: true });
});

test("a flag that names a whole repository leaves the refs unread, by the name as typed", () => {
  for (const text of ["git send-pack --all origin", "git send-pack --mirror origin", "git send-pack --stdin origin", "git http-push --all https://example.test/r.git", "git push --tags origin feat/x", "git push --follow-tags origin feat/x", "git push --prune origin feat/x"]) {
    assert.equal(targetsOf(text).readable, false, text);
  }
  assert.equal(targetsOf("git send-pack --dry-run origin feat/x").readable, true);
});

test("a subtree push names its repository and its refspec after the options that take a value", () => {
  for (const text of [
    "git subtree push --prefix=lib origin feat/x", "git subtree push -P lib origin feat/x", "git subtree push --prefix lib origin feat/x", "git subtree push -Plib origin feat/x",
    "git subtree push --prefix=lib --squash origin feat/x", "git subtree push --prefix=lib -m note origin feat/x", "git subtree push --prefix=lib --onto abc1234 origin feat/x",
    "git subtree push --prefix=lib -b branch origin feat/x", "git subtree push --prefix=lib -S origin feat/x", "git subtree push --prefix=lib -SABCD origin feat/x",
    "git subtree --prefix=lib push origin feat/x", "git subtree -P lib push origin feat/x", "git subtree -q -d push --prefix=lib --rejoin --ignore-joins --annotate=x origin feat/x",
  ]) {
    assert.deepEqual(targetsOf(text), { operands: ["origin", "feat/x"], readable: true }, text);
  }
});

test("a subtree push with an option, a count or a terminator that cannot be read leaves the refspec unread", () => {
  for (const text of ["git subtree push --prefix=lib origin", "git subtree push --prefix=lib origin feat/x main", "git subtree push --prefix=lib --unknown origin feat/x", "git subtree push --prefix=lib -- origin feat/x", "git subtree push"]) {
    assert.equal(targetsOf(text).readable, false, text);
  }
});

test("a transport is a destination: the default branch is named by any spelling of the ref and a feature branch is not", () => {
  for (const text of ["git send-pack origin main", "git send-pack origin feat/x:main", "git send-pack origin +main", "git send-pack origin refs/heads/main", "git send-pack --receive-pack /bin/true origin main", "git http-push https://example.test/r.git main", "git subtree push --prefix=lib origin main", "git subtree push --prefix lib origin lib-rev:main", "git subtree push -P lib origin refs/heads/main"]) {
    assert.deepEqual([destinationOf(text).resolved, destinationOf(text).isDefault], [true, true], text);
  }
  for (const text of ["git send-pack origin feat/x", "git send-pack origin feat/x:feat/y", "git http-push https://example.test/r.git feat/x", "git subtree push --prefix=lib origin feat/x", "git subtree push -P lib origin lib-rev:feat/y"]) {
    assert.deepEqual([destinationOf(text).resolved, destinationOf(text).isDefault], [true, false], text);
  }
});

test("a transport with no ref, a whole-repository flag or a ref that cannot be judged has no resolved destination", () => {
  for (const text of ["git send-pack origin", "git send-pack --all origin", "git send-pack --mirror origin", "git send-pack origin refs/tags/v1", "git subtree push --prefix=lib origin", "git subtree push --prefix=lib --unknown origin main"]) {
    assert.deepEqual(destinationOf(text), { resolved: false, isDefault: false, names: [], deletes: false }, text);
  }
});

test("only the transports that write remote refs are push transports", () => {
  for (const text of ["git push origin x", "git send-pack origin x", "git http-push https://example.test/r.git x", "git subtree push --prefix=lib origin x", "git subtree --prefix=lib push origin x"]) assert.equal(pushTransport(commandOf(text)), true, text);
  for (const text of ["git pull origin x", "git fetch origin", "git fetch-pack origin", "git http-fetch https://example.test/r.git abc1234", "git receive-pack /srv/r.git", "git subtree pull --prefix=lib origin x", "git subtree split --prefix=lib", "git subtree", "git status"]) assert.equal(pushTransport(commandOf(text)), false, text);
});

const unitOf = (text) => ({ call: { segments: [{ commands: [commandOf(text)] }] } });
const managed = { contributeFacts: () => ({ anyClone: true, managedClone: true, targetsFork: () => false }) };
const unmanaged = { contributeFacts: () => ({ anyClone: false, managedClone: false, targetsFork: () => false }) };

test("a transport from a clone that Calmer keeps for a contribution is denied like a plain push", () => {
  for (const text of ["git push origin feat/x", "git send-pack origin feat/x", "git http-push https://example.test/r.git feat/x", "git subtree push --prefix=lib origin feat/x"]) {
    assert.equal(contributionPush(unitOf(text), managed)?.rule, "plain-push", text);
    assert.equal(contributionPush(unitOf(text), unmanaged), null, text);
  }
  for (const text of ["git fetch origin", "git fetch-pack origin", "git subtree pull --prefix=lib origin main"]) assert.equal(contributionPush(unitOf(text), managed), null, text);
});
