import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/config.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { PREVIEW_TTL_MS } from "../../plugins/calmer/skills/calmer/scripts/core/preview.mjs";
import { applyMove, planMove } from "./lib/move.mjs";
import { NOW, REPO_STAMP, layerDoc, read, repoFile, world, write } from "./lib/world.mjs";

const OLD = "github.com/acme/widgets";
const NEW = "github.com/acme/calmer";
const LOCKS = layerDoc(REPO_STAMP, { "permissions.merge": "never", "size.mode": "off" }, { active: true });
const newLayer = (ctx) => join(ctx.home, "repos/github.com/acme/calmer/config.json");
const previewFile = (ctx, id) => join(ctx.home, "previews", `${id}.json`);
const moveCalls = (ctx) => ctx.exec.calls.filter((call) => call.includes("move"));
const text = (result) => result.lines.join("\n");

function configured(t, extra) {
  const ctx = world(t, extra);
  write(repoFile(ctx.home), LOCKS);
  return ctx;
}

function assertUntouched(ctx) {
  assert.deepEqual(read(repoFile(ctx.home)), LOCKS);
  assert.equal(existsSync(newLayer(ctx)), false);
  assert.deepEqual(moveCalls(ctx), []);
}

test("config move without --apply writes a preview, exits 0 and moves nothing", async (t) => {
  const ctx = configured(t);
  const result = await run(["move", OLD, NEW], ctx);
  assert.equal(result.exit, EXIT.ok, text(result));
  const { preview } = result.data;
  assert.equal(preview.kind, "config-move");
  assert.equal(preview.from, OLD);
  assert.equal(preview.to, NEW);
  assert.deepEqual(preview.keys, ["active", "permissions.merge", "size.mode"]);
  assert.deepEqual(read(previewFile(ctx, preview.id)), preview);
  assertUntouched(ctx);
});

test("the plan names the settings that the old name loses, the work that moves with them and the command to run", async (t) => {
  const ctx = configured(t);
  const result = await run(["move", OLD, NEW], ctx);
  const { id } = result.data.preview;
  assert.ok(text(result).includes(`move the settings of ${OLD} to ${NEW}: active, permissions.merge, size.mode`), text(result));
  assert.ok(text(result).includes(`${OLD} keeps none of them. Its worktrees and work records move with them.`), text(result));
  assert.ok(text(result).includes(`Nothing is moved yet. After the user agrees, run: calmer config move ${OLD} ${NEW} --apply ${id}`), text(result));
});

test("config move --apply moves the layer, spends the preview and a second apply finds none", async (t) => {
  const ctx = configured(t);
  const id = await planMove(ctx, OLD, NEW);
  const result = await applyMove(ctx, OLD, NEW, id);
  assert.equal(result.exit, EXIT.ok, text(result));
  assert.deepEqual(read(newLayer(ctx)), layerDoc(`repo:${NEW}`, LOCKS.set, { active: true }));
  assert.equal(existsSync(repoFile(ctx.home)), false);
  assert.equal(existsSync(previewFile(ctx, id)), false);
  const again = await applyMove(ctx, OLD, NEW, id);
  assert.equal(again.exit, EXIT.error);
  assert.match(text(again), /there is no preview with the id/);
});

test("config move --apply <id> without the names moves what the preview names", async (t) => {
  const ctx = configured(t);
  const id = await planMove(ctx, OLD, NEW);
  const result = await run(["move", "--apply", id], ctx);
  assert.equal(result.exit, EXIT.ok, text(result));
  assert.equal(existsSync(newLayer(ctx)), true);
  assert.equal(existsSync(repoFile(ctx.home)), false);
});

test("config move --apply refuses an unknown id, a preview of another kind and names that the preview does not hold", async (t) => {
  const ctx = configured(t);
  assert.equal((await applyMove(ctx, OLD, NEW, "0123456789abcdef")).exit, EXIT.error);
  const setPreview = (await run(["set", "--scope", "repo", "permissions.merge", "ask"], ctx)).data.preview;
  const wrongKind = await applyMove(ctx, OLD, NEW, setPreview.id);
  assert.equal(wrongKind.exit, EXIT.error);
  assert.match(text(wrongKind), /not a config move/);
  const id = await planMove(ctx, OLD, NEW);
  const other = await applyMove(ctx, OLD, "github.com/acme/other", id);
  assert.equal(other.exit, EXIT.error);
  assert.match(text(other), /moves github\.com\/acme\/widgets to github\.com\/acme\/calmer/);
  assertUntouched(ctx);
});

test("config move --apply refuses an expired preview, another session and another repository", async (t) => {
  const ctx = configured(t, { session: "sess-A" });
  const id = await planMove(ctx, OLD, NEW);
  const expired = await applyMove({ ...ctx, now: NOW + PREVIEW_TTL_MS + 1 }, OLD, NEW, id);
  assert.equal(expired.exit, EXIT.error);
  assert.match(text(expired), /refused \(expired\)/);
  const session = await applyMove({ ...ctx, session: "sess-B" }, OLD, NEW, id);
  assert.equal(session.exit, EXIT.error);
  assert.match(text(session), /refused \(session\)/);
  const repo = await applyMove({ ...ctx, identity: { host: "github.com", owner: "acme", repo: "elsewhere" } }, OLD, NEW, id);
  assert.equal(repo.exit, EXIT.error);
  assert.match(text(repo), /refused \(repo\)/);
  assertUntouched(ctx);
});

test("config move --apply of a preview that a newer calmer wrote exits 6 and keeps the file", async (t) => {
  const ctx = configured(t);
  const id = await planMove(ctx, OLD, NEW);
  const file = previewFile(ctx, id);
  write(file, { ...read(file), v: 3 });
  const before = readFileSync(file, "utf8");
  const result = await applyMove(ctx, OLD, NEW, id);
  assert.equal(result.exit, EXIT.incompatible);
  assert.match(text(result), /v3.*update calmer/);
  assert.equal(readFileSync(file, "utf8"), before);
  assertUntouched(ctx);
});

test("config move --apply refuses with exit 5 when the new name gained a layer after the preview", async (t) => {
  const ctx = configured(t);
  const id = await planMove(ctx, OLD, NEW);
  write(newLayer(ctx), layerDoc(`repo:${NEW}`, {}, { active: true }));
  const result = await applyMove(ctx, OLD, NEW, id);
  assert.equal(result.exit, EXIT.conflict);
  assert.deepEqual(read(repoFile(ctx.home)), LOCKS);
  assert.deepEqual(moveCalls(ctx), []);
});

test("a refused plan writes no preview", async (t) => {
  const ctx = world(t);
  assert.equal((await run(["move", OLD, NEW], ctx)).exit, EXIT.usage);
  write(repoFile(ctx.home), LOCKS);
  assert.equal((await run(["move", OLD, OLD], ctx)).exit, EXIT.usage);
  assert.equal((await run(["move", OLD, "../escape"], ctx)).exit, EXIT.usage);
  write(newLayer(ctx), layerDoc(`repo:${NEW}`, {}, { active: true }));
  assert.equal((await run(["move", OLD, NEW], ctx)).exit, EXIT.conflict);
  assert.equal(existsSync(join(ctx.home, "previews")), false);
});

test("config move takes two names, or --apply with an id", async (t) => {
  const ctx = configured(t);
  const id = await planMove(ctx, OLD, NEW);
  assert.equal((await run(["move", OLD], ctx)).exit, EXIT.usage);
  assert.equal((await run(["move", OLD, NEW, "extra"], ctx)).exit, EXIT.usage);
  assert.equal((await run(["move", OLD, NEW, "--apply"], ctx)).exit, EXIT.usage);
  assert.equal((await run(["move", OLD, "--apply", id], ctx)).exit, EXIT.usage);
  assert.equal((await run(["move"], ctx)).exit, EXIT.usage);
  assertUntouched(ctx);
});
