import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readEntries } from "./log.mjs";
import { emptyWorld, withWorld } from "./world.mjs";

const ENTRY = new URL("./cli-entry.mjs", import.meta.url).pathname;
const quoted = (text) => `'${String(text).replace(/'/g, "'\\''")}'`;
const summary = (entries) => entries.map((entry) => `#${entry.n} gh ${entry.argv.join(" ")}`).join("\n");

export function installFakeGh({ dir, world = emptyWorld(), handlersDir }) {
  const binDir = join(dir, "bin");
  mkdirSync(binDir, { recursive: true });
  writeFileSync(join(binDir, "gh"), `#!/bin/sh\nexec ${quoted(process.execPath)} ${quoted(ENTRY)} "$@"\n`);
  chmodSync(join(binDir, "gh"), 0o755);
  const worldPath = join(dir, "world.json");
  const logPath = join(dir, "calls.jsonl");
  writeFileSync(worldPath, `${JSON.stringify(world, null, 2)}\n`);
  writeFileSync(logPath, "");
  const env = { FAKE_GH_WORLD: worldPath, FAKE_GH_LOG: logPath, ...(handlersDir === undefined ? {} : { FAKE_GH_HANDLERS: handlersDir }) };
  const calls = () => readEntries(logPath);
  return {
    binDir, worldPath, logPath, env, calls,
    world: () => withWorld(worldPath, (current) => structuredClone(current)),
    update: (change) => withWorld(worldPath, change),
    inject: (...faults) => withWorld(worldPath, (current) => { current.faults.push(...faults); }),
    run(args, { env: extra = {}, input = "", cwd } = {}) {
      const result = spawnSync(join(binDir, "gh"), args, { env: { PATH: process.env.PATH, ...env, ...extra }, input, cwd, encoding: "utf8" });
      return { status: result.status, stdout: result.stdout, stderr: result.stderr };
    },
    assertNoCalls() {
      const entries = calls();
      if (entries.length > 0) throw new Error(`fake gh: expected 0 calls and found ${entries.length}:\n${summary(entries)}`);
    },
    assertNoForbidden() {
      const found = calls().filter((entry) => entry.forbidden !== undefined);
      if (found.length > 0) throw new Error(`fake gh recorded a forbidden call:\n${found.map((entry) => `#${entry.n} gh ${entry.argv.join(" ")}: ${entry.forbidden}`).join("\n")}`);
    },
  };
}

export function createFakeGh(t, { failOnForbidden = true, ...options } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "fake-gh-"));
  const fake = installFakeGh({ dir, ...options });
  t.after(() => {
    try {
      if (failOnForbidden) fake.assertNoForbidden();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  return fake;
}
