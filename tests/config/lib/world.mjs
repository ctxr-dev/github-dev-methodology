import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createFsAtomic, loadSinks } from "../../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { loadRegistry } from "../../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { seededMasker } from "../../seams/lib/masker.mjs";
import { REPO_ROOT, SCRIPTS_DIR, SKILL_DIR, tmpDir } from "../../seams/lib/tmp.mjs";

export { REPO_ROOT, SCRIPTS_DIR, SKILL_DIR, tmpDir };
export const FIXTURES = join(REPO_ROOT, "tests/fixtures");
export const IDENTITY = Object.freeze({ host: "github.com", owner: "acme", repo: "widgets" });
export const NOW = Date.parse("2026-12-01T10:00:00.000Z");
export const GLOBAL_STAMP = "global";
export const ORG_STAMP = "org:github.com/acme";
export const REPO_STAMP = "repo:github.com/acme/widgets";

export function write(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof value === "string" ? value : `${JSON.stringify(value, null, 2)}\n`);
}

export const read = (path) => JSON.parse(readFileSync(path, "utf8"));

export function fakeExec({ ancestor = null, outputs = {} } = {}) {
  const calls = [];
  return {
    calls,
    clientAncestor: () => ancestor,
    run(tool, args = [], options = {}) {
      calls.push([tool, ...args]);
      return outputs[[tool, ...args].join(" ")] ?? { status: 0, signal: null, stdout: "", stderr: "", error: null, cwd: options.cwd };
    },
  };
}

export function world(t, extra = {}) {
  const home = tmpDir(t, "cfg-home-");
  const masker = seededMasker();
  const atomic = createFsAtomic({ sinks: loadSinks(join(SKILL_DIR, "assets/sinks")), masker });
  const registry = loadRegistry(join(FIXTURES, "config/registry"));
  return { home, atomic, registry, masker, mask: masker.mask, identity: IDENTITY, cwd: tmpDir(t, "cfg-repo-"), exec: fakeExec(), now: NOW, isTerminal: true, session: null, ...extra };
}

export const layerFile = (home, ...parts) => join(home, ...parts, "config.json");
export const globalFile = (home) => layerFile(home);
export const orgFile = (home) => layerFile(home, "orgs", "github.com", "acme");
export const repoFile = (home) => layerFile(home, "repos", "github.com", "acme", "widgets");
export const layerDoc = (scope, set, extra = {}) => ({ v: 2, scope, set, ...extra });
