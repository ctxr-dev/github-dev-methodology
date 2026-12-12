import assert from "node:assert/strict";
import { test } from "node:test";
import { cloneOf } from "./lib/folder-clone.mjs";
import { CALLERS, allLocks, judgeFrom, targetWorld } from "./lib/target-world.mjs";

const UPSTREAM = "ctxr-dev/calmer";
const FORMER = `ctxr-dev/${["github", "dev", "methodology"].join("-")}`;
const NEVER = /setting for it is Never/;
const FORK_URL = "https://github.com/alex/calmer.git";
const UPSTREAM_URL = `https://github.com/${UPSTREAM}.git`;
const WRITE = "gh pr create --title x --body y --head alex:fix/x";

const SPELLINGS = Object.freeze([
  ["a www host", `www.github.com/${UPSTREAM}`],
  ["an ssh host", `ssh.github.com/${UPSTREAM}`],
  ["a port", `github.com:443/${UPSTREAM}`],
  ["a trailing dot", `GitHub.com./${UPSTREAM}`],
  ["a user", `git@github.com/${UPSTREAM}`],
  ["a trailing slash", `github.com/${UPSTREAM}/`],
  ["upper case", `GITHUB.com/CTXR-dev/Calmer`],
  ["a suffix", `github.com/${UPSTREAM}.git`],
  ["an escaped path", "github.com/ctxr-dev%2F%63almer"],
]);

const NOT_UPSTREAM = Object.freeze([
  ["another owner", "alex/calmer"],
  ["a host that starts with the letters of github.com", `github.com.evil.example/${UPSTREAM}`],
  ["a host that ends with the letters of github.com", `evilgithub.com/${UPSTREAM}`],
  ["a host of another site", `ghe.example.com/${UPSTREAM}`],
  ["a path with a fourth part", `github.com/${UPSTREAM}/extra`],
]);

const UNREADABLE = Object.freeze([
  ["a dot owner", "github.com/../calmer"],
  ["a dot repository", "github.com/ctxr-dev/.."],
  ["an empty owner", "github.com//calmer"],
  ["a host that is not a host", `not a host/${UPSTREAM}`],
  ["a broken escape", "github.com/ctxr-dev/%zz"],
]);

const STRICT_UPSTREAM = { "github.com/alex/calmer": allLocks("ask"), [`github.com/${UPSTREAM}`]: allLocks("never") };

async function assertDenied(world, cwd, label) {
  for (const caller of CALLERS) {
    const verdict = await judgeFrom(world, caller, WRITE, cwd);
    assert.equal(verdict.d, "deny", `${caller.client}: ${label}`);
    assert.match(verdict.r, NEVER, `${caller.client}: ${label}`);
  }
}

test("a gh default that names the set-up upstream on any spelling of its host is judged by the layer of the upstream", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask"), siblings: STRICT_UPSTREAM });
  for (const [name, value] of SPELLINGS) await assertDenied(world, cloneOf(t, { origin: FORK_URL }, { resolved: { origin: value } }), name);
});

test("a gh default that names another repository or another host is not the upstream", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask"), siblings: STRICT_UPSTREAM });
  for (const [name, value] of NOT_UPSTREAM) {
    const cwd = cloneOf(t, { origin: FORK_URL }, { resolved: { origin: value } });
    for (const caller of CALLERS) assert.doesNotMatch((await judgeFrom(world, caller, WRITE, cwd)).r ?? "", NEVER, `${caller.client}: ${name}`);
  }
});

test("a gh default that names the upstream by its former name is still the upstream", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask") });
  for (const value of [FORMER, `www.github.com/${FORMER}`]) {
    const cwd = cloneOf(t, { origin: FORK_URL }, { resolved: { origin: value } });
    for (const caller of CALLERS) assert.notEqual((await judgeFrom(world, caller, WRITE, cwd)).d, "allow", `${caller.client}: ${value}`);
  }
});

test("a gh default that cannot be read as a repository leaves the clone to be judged by its remotes", async (t) => {
  const world = await targetWorld(t, { permissions: allLocks("ask"), siblings: STRICT_UPSTREAM });
  for (const [name, value] of UNREADABLE) await assertDenied(world, cloneOf(t, { origin: UPSTREAM_URL }, { resolved: { origin: value } }), name);
});
