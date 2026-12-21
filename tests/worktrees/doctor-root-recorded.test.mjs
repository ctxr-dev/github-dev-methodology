import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "../../plugins/calmer/skills/calmer/scripts/commands/config.mjs";
import { doctorChecks } from "../../plugins/calmer/skills/calmer/scripts/core/doctor-checks/worktrees-leases.mjs";
import { EXIT } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { loadRegistry } from "../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { SKILL_DIR, globalFile, world } from "../config/lib/world.mjs";
import { dispatch } from "./lib/dispatch.mjs";
import { makeEnv } from "./lib/env.mjs";

const refusedGit = { binary: () => { throw Object.assign(new Error("not recorded"), { name: "ExecRefused" }); } };
const rootLine = (home) => doctorChecks({ home, env: {}, cwd: home, exec: refusedGit }).find((line) => line.id === "worktrees-root");

function homeRecording(t, value) {
  const home = mkdtempSync(join(tmpdir(), "wt-root-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  writeFileSync(join(home, "config.json"), JSON.stringify({ v: 2, scope: "global", set: { "worktrees.root": value } }));
  return home;
}

for (const value of ["Calmer/worktrees", "~/Calmer/worktrees", 5]) {
  test(`doctor says that the recorded root ${JSON.stringify(value)} is not an absolute folder and where worktrees live instead`, (t) => {
    const home = homeRecording(t, value);
    const line = rootLine(home);
    assert.equal(line.level, "warn");
    assert.equal(line.message, `the recorded worktrees root ${JSON.stringify(value)} is not an absolute folder, so worktrees live in ${join(home, "worktrees")}, the legacy folder inside the Calmer home: set an absolute folder with calmer config set --scope global worktrees.root <absolute folder>`);
  });
}

test("doctor keeps its ok line for a recorded absolute root", (t) => {
  const root = join(tmpdir(), "wt-root-absolute", "worktrees");
  const line = rootLine(homeRecording(t, root));
  assert.deepEqual([line.level, line.message], ["ok", `worktrees live in ${root} (the root recorded in the Calmer home config)`]);
});

test("calmer doctor prints the same line for a recorded relative root", async (t) => {
  const env = makeEnv(t);
  writeFileSync(join(env.home, "config.json"), JSON.stringify({ v: 2, scope: "global", set: { "worktrees.root": "Calmer/worktrees" } }));
  const shown = await dispatch(env, ["doctor"]);
  assert.match(shown.text, /the recorded worktrees root "Calmer\/worktrees" is not an absolute folder, so worktrees live in /);
  assert.doesNotMatch(shown.text, /no root is recorded/);
});

for (const value of ["Calmer/worktrees", "~/Calmer/worktrees", "~"]) {
  test(`config set refuses the worktrees root ${JSON.stringify(value)} at write time and stores nothing`, async (t) => {
    const ctx = world(t, { registry: loadRegistry(join(SKILL_DIR, "assets/registry")) });
    const refused = await run(["set", "--scope", "global", "worktrees.root", value], ctx);
    assert.equal(refused.exit, EXIT.usage);
    assert.match(refused.lines.join("\n"), /worktrees\.root must be an absolute folder/);
    assert.equal(existsSync(globalFile(ctx.home)), false);
  });
}
