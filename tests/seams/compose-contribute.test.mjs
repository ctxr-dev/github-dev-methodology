import assert from "node:assert/strict";
import { test } from "node:test";
import { composeWorld, layerOf } from "./lib/compose-world.mjs";

const OUTSIDER = Object.freeze({ admin: false, maintain: false, push: false, triage: false, pull: true });
const UPSTREAM = Object.freeze({ slug: "ctxr-dev/calmer", record: { private: false, permissions: OUTSIDER } });
const REPOSITORIES = Object.freeze(["acme/widgets", UPSTREAM]);
const TOOL_READ = /^(--version|auth token)$/;

const SETUPS = Object.freeze([
  ["a repository with no origin", { origin: null }],
  ["a repository on another host", { origin: "https://git.example.com/acme/widgets.git", host: "git.example.com", layer: layerOf({ profile: "solo" }, true, "git.example.com") }],
  ["the branches-only profile", { layer: layerOf({ profile: "branches-only" }) }],
]);

for (const [setup, options] of SETUPS) {
  test(`calmer contribute runs from ${setup}, and its first call that reaches GitHub targets ctxr-dev/calmer`, (t) => {
    const w = composeWorld(t, { ...options, repos: REPOSITORIES });
    const run = w.asProcess(["contribute"]);
    assert.equal(run.exit, 0, run.out + run.err);
    assert.match(run.out, /on GitHub, \w+ token, read access to ctxr-dev\/calmer/);
    assert.match(run.out, /could this let someone get around a lock or leak a secret/);
    const reaching = w.fake.calls().filter((call) => !TOOL_READ.test(call.argv.join(" ")));
    assert.equal(reaching[0].graphql.operation, "CtViewer");
    assert.deepEqual(reaching[0].graphql.variables, { owner: "ctxr-dev", name: "calmer" });
    assert.equal(JSON.stringify(reaching).includes("acme/widgets"), false);
  });
}
