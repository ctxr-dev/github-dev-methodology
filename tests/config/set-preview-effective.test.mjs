import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/config.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { GLOBAL_STAMP, ORG_STAMP, REPO_STAMP, globalFile, layerDoc, orgFile, repoFile, world, write } from "./lib/world.mjs";

const text = (result) => result.lines.join("\n");
const WIDGETS = "github.com/acme/widgets";
const previewFiles = (home) => { try { return readdirSync(join(home, "previews")); } catch { return []; } };
const widgets = (ctx, set, extra = { active: true }) => write(repoFile(ctx.home), layerDoc(REPO_STAMP, set, extra));

test("a global write lists a repository whose own value only overrides part of an object key as changed", async (t) => {
  const ctx = world(t);
  write(globalFile(ctx.home), layerDoc(GLOBAL_STAMP, { reviewers: { a: { mode: "own" } } }));
  widgets(ctx, { reviewers: { a: { mode: "mine" } } });
  const result = await run(["set", "--scope", "global", "reviewers", '{"a":{"mode":"own"},"b":{"mode":"own"}}'], ctx);
  assert.equal(result.exit, EXIT.needsUser);
  assert.deepEqual(result.data.preview.affected, [WIDGETS]);
  assert.deepEqual(result.data.preview.unaffected, []);
});

test("a global write lists a repository as unaffected when its own entry wins every part of the new value", async (t) => {
  const ctx = world(t);
  widgets(ctx, { reviewers: { a: { mode: "mine" } } });
  const result = await run(["set", "--scope", "global", "reviewers", '{"a":{"mode":"own"}}'], ctx);
  assert.deepEqual(result.data.preview.affected, []);
  assert.deepEqual(result.data.preview.unaffected, [WIDGETS]);
});

test("a global write that keeps the value every repository already has lists them all as unaffected", async (t) => {
  const ctx = world(t);
  write(globalFile(ctx.home), layerDoc(GLOBAL_STAMP, { "size.limit": 300 }));
  widgets(ctx, {});
  const result = await run(["set", "--scope", "global", "size.limit", "300"], ctx);
  assert.deepEqual(result.data.preview.affected, []);
  assert.deepEqual(result.data.preview.unaffected, [WIDGETS]);
});

test("a global write sees an organization layer that overrides part of an object key", async (t) => {
  const ctx = world(t);
  write(orgFile(ctx.home), layerDoc(ORG_STAMP, { reviewers: { a: { mode: "mine" } } }));
  widgets(ctx, {});
  const result = await run(["set", "--scope", "global", "reviewers", '{"b":{"mode":"own"}}'], ctx);
  assert.deepEqual(result.data.preview.affected, [WIDGETS]);
});

test("an organization write lists only set-up repositories and sees a partial repository override", async (t) => {
  const ctx = world(t);
  widgets(ctx, { reviewers: { a: { mode: "mine" } } });
  write(join(ctx.home, "repos/github.com/acme/gadgets/config.json"), layerDoc("repo:github.com/acme/gadgets", {}, { active: false }));
  write(join(ctx.home, "repos/github.com/acme/tools/config.json"), layerDoc("repo:github.com/acme/tools", { reviewers: { b: { mode: "own" } } }, { active: true }));
  const result = await run(["set", "--scope", "org", "reviewers", '{"a":{"mode":"own"}}'], ctx);
  assert.deepEqual(result.data.preview.affected, ["github.com/acme/tools"]);
  assert.deepEqual(result.data.preview.unaffected, [WIDGETS]);
  assert.doesNotMatch(text(result), /gadgets/);
});

test("an organization write in a repository with no origin is refused before a preview exists", async (t) => {
  const ctx = world(t, { identity: { host: "local", owner: null, repo: "0123456789abcdef" } });
  const result = await run(["set", "--scope", "org", "size.limit", "300"], ctx);
  assert.equal(result.exit, EXIT.usage);
  assert.match(text(result), /no origin has no organization layer/);
  assert.deepEqual(previewFiles(ctx.home), []);
});
