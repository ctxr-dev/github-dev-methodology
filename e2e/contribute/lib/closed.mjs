import { existsSync, readFileSync, readdirSync, statSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { readChain } from "../../scenarios/lib/worktree-kit.mjs";
import { KEY, LOGIN, UPSTREAM_SLUG } from "./world.mjs";

const COPY_FILE = fileURLToPath(new URL("../../../plugins/calmer/skills/calmer/assets/contribute/copy.json", import.meta.url));

const linkHandler = (world, source, name) => symlinkSync(fileURLToPath(new URL(source, import.meta.url)), join(world.sandbox.root, "handlers", `${name}.mjs`));

export function serveUpstreamPullState(world) {
  linkHandler(world, "./contrib-state-handler.mjs", "contrib-state");
  linkHandler(world, "../../scenarios/lib/handlers/e2e-pulls.mjs", "e2e-pulls");
}

const headCommit = (oid) => ({
  oid,
  pushedAt: new Date().toISOString(),
  rollup: "SUCCESS",
  checks: [{ kind: "CheckRun", name: "build", status: "COMPLETED", conclusion: "SUCCESS", required: true }],
});

export function seedSnapshot(world, number, headSha) {
  world.gh.update((state) => {
    state.threads ??= {};
    state.reviewRequests = { ...(state.reviewRequests ?? {}), [`PR_e2e_${number}`]: { draft: true, requested: [], asked: [], native: [], nativeAfterSeconds: 1, readyAt: null } };
    state.e2ePulls ??= { pulls: {}, collaborators: {}, loads: {} };
    state.e2ePulls.pulls[`${UPSTREAM_SLUG}#${number}`] = {
      nodeId: `PR_e2e_${number}`, number, author: LOGIN, files: ["src/answer.mjs"], codeowners: null, reviewDecision: null, mergeState: "CLEAN",
      requiredContexts: [], updatedAt: new Date().toISOString(), commits: [headCommit(headSha)], reviews: [], threadIds: [], assignees: [],
    };
  });
}

export function closePull(world, number, { merged = false } = {}) {
  world.gh.update((state) => {
    const pull = state.contrib.pulls[UPSTREAM_SLUG].find((entry) => entry.number === number);
    pull.state = "closed";
    pull.merged = merged;
  });
}

export const upstreamPull = (world, number) => world.gh.world().contrib.pulls[UPSTREAM_SLUG].find((entry) => entry.number === number);

export function filesUnder(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) filesUnder(path, out);
    else out.push(path);
  }
  return out;
}

export const leaseHead = (world) => readChain(world, KEY, UPSTREAM_SLUG).head;

export const leaseStates = (world) => readChain(world, KEY, UPSTREAM_SLUG).states;

function findKey(value, key) {
  if (value === null || typeof value !== "object") return undefined;
  if (typeof value[key] === "string") return value[key];
  for (const item of Object.values(value)) {
    const found = findKey(item, key);
    if (found !== undefined) return found;
  }
  return undefined;
}

export const approvedCopy = (key) => findKey(JSON.parse(readFileSync(COPY_FILE, "utf8")), key);
