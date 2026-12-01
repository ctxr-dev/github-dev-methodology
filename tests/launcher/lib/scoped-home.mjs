import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { sharedAtomicOf } from "../../../plugins/calmer/skills/calmer/scripts/clients/probe.mjs";
import { ASSETS_DIR } from "../../../plugins/calmer/skills/calmer/scripts/core/config/context.mjs";
import { emptyLayer, setKey, writeLayer } from "../../../plugins/calmer/skills/calmer/scripts/core/config/layers.mjs";
import { emptyState } from "../../../plugins/calmer/skills/calmer/scripts/core/drift/state.mjs";
import { STATE_KIND, driftStatePath } from "../../../plugins/calmer/skills/calmer/scripts/core/drift/store.mjs";
import { loadRegistry } from "../../../plugins/calmer/skills/calmer/scripts/core/registry/load.mjs";
import { githubHost } from "../../../plugins/calmer/skills/calmer/scripts/providers/github/adapter.mjs";

export const IDENTITY = Object.freeze({ host: "github.com", owner: "o", repo: "r" });

export const passingState = (now = Date.now()) => ({ ...emptyState(), session_checked_at: new Date(now).toISOString() });

export async function seedDriftState(home, state = passingState()) {
  await sharedAtomicOf().writeKind(STATE_KIND, driftStatePath(home), state);
}

export async function homeWithMerge(home, merge, { identity = IDENTITY, hosts = null } = {}) {
  mkdirSync(join(home, "state"), { recursive: true });
  const registry = loadRegistry(join(ASSETS_DIR, "registry"));
  const atomic = sharedAtomicOf();
  const global = { home, scope: "global", identity, atomic, registry };
  await setKey({ ...global, key: "permissions.merge", value: merge });
  if (hosts !== null) await setKey({ ...global, key: "provider.github.hosts", value: hosts });
  await writeLayer({ home, scope: "repo", identity, atomic, layer: { ...emptyLayer("repo", identity), active: true } });
  await seedDriftState(home);
  return home;
}

export const BOT_PULL = Object.freeze({ kind: "pull-request", author: "dependabot[bot]", update: "patch", waitMet: true, checksSucceeded: 2, headSha: "abc1234def", reviews: [] });

export function recordingHost(facts, over = {}) {
  const created = [];
  const reads = [];
  const entry = {
    id: "fake-host",
    hosts: ["github.com"],
    hostsKey: "provider.github.hosts",
    trackerKinds: [],
    guardPatterns: () => githubHost.guardPatterns(),
    create: (options) => (created.push(options), { contracts: () => [], probes: () => [], scopeFacts: async (target) => (reads.push(target), facts) }),
    ...over,
  };
  return { entry, created, reads };
}
