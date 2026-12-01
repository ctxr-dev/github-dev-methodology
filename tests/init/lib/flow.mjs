import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ASSETS_DIR } from "../../../plugins/calmer/skills/calmer/scripts/core/config/context.mjs";
import { readLayer } from "../../../plugins/calmer/skills/calmer/scripts/core/config/layers.mjs";
import { createFsAtomic, loadSinks } from "../../../plugins/calmer/skills/calmer/scripts/core/fs-atomic.mjs";
import { CATEGORIES } from "../../../plugins/calmer/skills/calmer/scripts/core/init/categories.mjs";
import { LOCK_KEYS } from "../../../plugins/calmer/skills/calmer/scripts/core/init/cards.mjs";
import { loadCopy } from "../../../plugins/calmer/skills/calmer/scripts/core/init/copy.mjs";
import { runInit } from "../../../plugins/calmer/skills/calmer/scripts/core/init/run.mjs";
import { installMasker } from "../../../plugins/calmer/skills/calmer/scripts/core/output.mjs";
import { loadRegistry } from "../../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { loadProfiles } from "../../../plugins/calmer/skills/calmer/scripts/core/registry/profiles.mjs";

installMasker({ mask: async (text) => text, scan: async () => ({ hits: [], complete: true }) });

export const NOW = 1_700_000_000_000;
export const REPO = Object.freeze({ host: "github.com", owner: "acme", repo: "widgets" });
export const realRegistry = () => loadRegistry(join(ASSETS_DIR, "registry"));
export const profiles = () => loadProfiles(join(ASSETS_DIR, "profiles"));
export const copy = () => loadCopy(ASSETS_DIR);

export function fullRegistry() {
  const real = realRegistry();
  const rows = new Map(real.rows);
  const categoryRows = Object.fromEntries(CATEGORIES.map((category) => [category.id, category.rows]));
  const add = (row) => rows.set(row.id, Object.freeze({ since: "2.0.0", requires: [], layers: ["global", "org", "repo"], profile_derived: false, per_reviewer: false, yield: null, copy: null, ...row }));
  for (const key of LOCK_KEYS) add({ id: key, category: "permissions", type: { enum: ["ask", "scoped", "never"] }, default: "ask" });
  for (const question of copy().questions.values()) {
    const bound = [...rows.values()].some((row) => row.id === question.key || row.copy === question.id);
    if (question.via === "card" || bound) continue;
    const ids = question.options.map((option) => option.id).filter((id) => id !== "inherit");
    const id = question.key ?? `fixture.${question.id.replace(".", "_")}`;
    if (question.values !== undefined) add({ id, category: categoryRows[question.category], type: "boolean", default: true, copy: question.id });
    else add({ id, category: categoryRows[question.category], type: question.text === true ? { type: "string" } : { enum: ids }, default: question.text === true ? "" : (question.options.find((option) => option.default)?.id ?? ids[0]), copy: question.id });
  }
  return Object.freeze({ rows, files: new Map(), digest: "fixture" });
}

export function withRows(registry, ...extra) {
  const rows = new Map(registry.rows);
  for (const row of extra) rows.set(row.id, Object.freeze({ since: 1, requires: [], layers: ["global", "org", "repo"], profile_derived: false, per_reviewer: false, yield: null, copy: null, ...row }));
  return Object.freeze({ rows, files: new Map(), digest: "fixture" });
}

export function withoutRows(registry, ...ids) {
  const rows = new Map([...registry.rows].filter(([id]) => !ids.includes(id)));
  return Object.freeze({ rows, files: new Map(), digest: "fixture" });
}

export function world(t, { identity = null, registry = realRegistry(), facts = {}, sentinel = true, extra = {} } = {}) {
  const account = realpathSync(mkdtempSync(join(tmpdir(), "calmer-init-")));
  t.after(() => rmSync(account, { recursive: true, force: true }));
  const home = join(account, ".calmer");
  if (sentinel) {
    mkdirSync(home, { recursive: true });
    writeFileSync(join(account, ".calmer.configured"), `${home}\n`);
  }
  const atomic = createFsAtomic({ sinks: loadSinks(join(ASSETS_DIR, "sinks")) });
  const base = { account, isTerminal: false, ancestor: null, identity, registry, profiles: profiles(), mask: (text) => text, now: NOW, env: {}, facts, repoRoot: null, ...extra };
  const run = (args, more = {}) => runInit(args, { ...base, ...more });
  const layer = (scope) => readLayer({ home, scope, identity, atomic, registry });
  const answer = (...pairs) => JSON.stringify({ answers: pairs.map(([question, option, text]) => ({ question, ...(text === undefined ? { option } : { text }) })) });
  return { account, home, atomic, run, layer, answer, base };
}
