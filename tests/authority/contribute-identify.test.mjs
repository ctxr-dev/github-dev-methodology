import assert from "node:assert/strict";
import { test } from "node:test";
import { contributeFacts, identityOf } from "../../plugins/calmer/skills/calmer/scripts/core/authority/contribute-facts.mjs";
import { productionContext } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide-defaults.mjs";

const FORK_URL = "https://github.com/Alex/Calmer.git";
const readable = (url) => `readable:${identityOf(url)}`;
const held = new Set([readable(FORK_URL)]);
const withRemote = (args) => (args[0] !== "remote" ? { status: 128, stdout: "" } : { status: 0, stdout: args.length === 1 ? "fork\n" : `${FORK_URL}\n` });
const withoutRemote = (args) => (args[0] !== "remote" ? { status: 128, stdout: "" } : { status: 0, stdout: "" });

const factsOf = (git, extra = {}) => contributeFacts({ git, cwd: "/work", calmerHome: "/home/calmer", realpath: (path) => path, forkIdentities: () => held, ...extra })([]);

test("the facts compare the push urls of the remotes through the identify function they are given", () => {
  assert.equal(factsOf(withRemote, { identify: readable }).targetsFork([]), true);
  assert.equal(factsOf(withRemote).targetsFork([]), false);
});

test("the facts compare the operands of a push through the identify function they are given", () => {
  assert.equal(factsOf(withoutRemote, { identify: readable }).targetsFork([FORK_URL]), true);
  assert.equal(factsOf(withoutRemote, { identify: readable }).targetsFork(["https://github.com/alex/other.git"]), false);
  assert.equal(factsOf(withoutRemote).targetsFork([FORK_URL]), false);
});

test("the production context hands the identify function of its context to the facts", () => {
  const exec = { run: (tool, args) => withRemote(args) };
  const protectedFacts = { calmerHome: "/home/calmer", account: "/home/calmer", realpath: (path) => path };
  const built = productionContext({ protectedFacts, settingsState: null, exec, cwd: "/work", forkIdentities: () => held, identifyRemote: readable });
  assert.equal(built.contributeFacts([]).targetsFork([]), true);
  const plain = productionContext({ protectedFacts, settingsState: null, exec, cwd: "/work", forkIdentities: () => held });
  assert.equal(plain.contributeFacts([]).targetsFork([]), false);
});
