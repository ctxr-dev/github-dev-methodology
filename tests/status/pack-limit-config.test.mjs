import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { composeWorld, gitIn } from "../seams/lib/compose-world.mjs";
import "../seams/lib/scoped-account.preload.mjs";
import { load } from "./lib/paths.mjs";

const { createContextPack } = await load("core/context/pack.mjs");

const KEY = "context.pack_max_chars";
const SESSION = { CLAUDE_CODE_SESSION_ID: "sess-pack-1" };
const CUT_LINE = /^cut: the rest does not fit in (\d+) characters$/m;

function readyWorld(t) {
  const world = composeWorld(t, { extraEnv: SESSION });
  process.env.CALMER_TEST_ACCOUNT = world.account;
  writeFileSync(join(world.repo, "README.md"), "hello\n");
  gitIn(world.repo, "add", "-A");
  gitIn(world.repo, "-c", "user.name=T", "-c", "user.email=t@example.test", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "first");
  const brief = join(world.base, "brief.md");
  const criteria = Array.from({ length: 300 }, (_, index) => `- criterion number ${index} states a long enough sentence to use up the budget quickly`);
  writeFileSync(brief, ["## Acceptance", ...criteria].join("\n"));
  return { world, brief };
}

async function setKey(world, value) {
  const preview = await world.inProcess(["config", "set", "--scope", "global", KEY, value]);
  const id = /--apply ([0-9a-f]{16})/.exec(preview.out)?.[1];
  assert.ok(id, preview.out + preview.err);
  return world.inProcess(["config", "set", "--apply", id]);
}

const packOf = (out) => out.slice(out.indexOf("context for"));

test("an applied context.pack_max_chars is the limit of the pack that work prints", async (t) => {
  const { world, brief } = readyWorld(t);
  const applied = await setKey(world, "600");
  assert.equal(applied.exit, 0, applied.out + applied.err);
  const worked = await world.inProcess(["work", "ABC-1", "--branch", "feat/abc-1", "--brief-file", brief]);
  assert.equal(worked.exit, 0, worked.out + worked.err);
  const pack = packOf(worked.out);
  assert.ok(pack.trimEnd().length <= 600, String(pack.length));
  assert.equal(CUT_LINE.exec(pack)?.[1], "600");
});

test("with the key unset the pack keeps the default of 4,000 characters", async (t) => {
  const { world, brief } = readyWorld(t);
  const worked = await world.inProcess(["work", "ABC-1", "--branch", "feat/abc-1", "--brief-file", brief]);
  assert.equal(worked.exit, 0, worked.out + worked.err);
  const pack = packOf(worked.out);
  assert.ok(pack.trimEnd().length <= 4000 && pack.trimEnd().length > 3000, String(pack.length));
  assert.equal(CUT_LINE.exec(pack)?.[1], "4000");
  const head = worked.out.slice(0, worked.out.indexOf("context for"));
  assert.match(head, /^lease: ABC-1 held by .*\nbranch: feat\/abc-1\nworktree: .*\n$/);
});

test("a configured limit that is not a positive whole number is not used, and the default of 4,000 characters stays", async () => {
  const rows = Array.from({ length: 200 }, (_, index) => `- [ ] \`npm run check-${index}\` -> exits 0 and prints the row ${index}`);
  const brief = ["## Acceptance", "", ...rows].join("\n");
  for (const value of ["600", 0, -5, 612.5, null, undefined]) {
    const pack = createContextPack({ config: (key) => (key === KEY ? value : undefined), readFile: () => brief });
    const lines = await pack({ key: "ABC-1", briefFile: "/work/brief.md" });
    assert.match(lines.join("\n"), /cut: the rest does not fit in 4000 characters/, String(value));
  }
});
