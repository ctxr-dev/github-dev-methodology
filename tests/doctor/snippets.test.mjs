import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { LEGACY } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/legacy.mjs";
import { worktreesDir } from "../../plugins/calmer/skills/calmer/scripts/core/paths.mjs";
import { CHECKS_DIR } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/discover.mjs";
import { doctorWorld } from "./lib/world.mjs";

const IDENTITY = { host: "github.com", owner: "ctxr-dev", repo: "calmer" };
const NO_GIT = { binary: () => { throw Object.assign(new Error("no record"), { name: "ExecRefused" }); } };

test("worktrees outside the working folder print the exact Claude and Codex entries and edit no client file", async (t) => {
  const world = doctorWorld(t, { ports: { exec: NO_GIT, identity: IDENTITY, layersRead: { layers: [], error: null } } });
  const claudeFile = join(world.account, ".claude", "settings.json");
  mkdirSync(join(world.account, ".claude"), { recursive: true });
  writeFileSync(claudeFile, '{"permissions":{}}\n');
  const codexFile = join(world.account, ".codex", "config.toml");
  mkdirSync(join(world.account, ".codex"), { recursive: true });
  writeFileSync(codexFile, "model = 'x'\n");
  const before = [readFileSync(claudeFile, "utf8"), readFileSync(codexFile, "utf8")];
  const dir = worktreesDir(world.home, IDENTITY);
  const lines = LEGACY["worktrees-leases"](world.ports, await import(`${CHECKS_DIR}/worktrees-leases.mjs`));
  const snippet = lines.find((line) => line.id === "client-snippets");
  assert.ok(snippet, JSON.stringify(lines));
  assert.ok(snippet.message.includes(JSON.stringify({ permissions: { additionalDirectories: [dir] } })));
  assert.ok(snippet.message.includes(`writable_roots = [${JSON.stringify(dir)}]`));
  assert.deepEqual([readFileSync(claudeFile, "utf8"), readFileSync(codexFile, "utf8")], before);
});
