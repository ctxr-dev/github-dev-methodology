import { symlinkSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BRANCH, LOGIN, UPSTREAM_SLUG, createContribWorld } from "./world.mjs";

const HANDLER = fileURLToPath(new URL("../../scenarios/lib/handlers/e2e-pulls.mjs", import.meta.url));

export const MAINTAINER = "maint-lee";
export const THREAD = "THREAD-1";

export const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
export const oidOf = (word) => word.padEnd(40, "0").slice(0, 40);

const keyOf = (number) => `${UPSTREAM_SLUG}#${number}`;
const nodeOf = (number) => `PR_e2e_${number}`;

export async function createOutsideWorld(t, options = {}) {
  const c = await createContribWorld(t, options);
  symlinkSync(HANDLER, join(c.world.sandbox.root, "handlers", "e2e-pulls.mjs"));
  c.world.gh.update((state) => {
    state.reviewDirectory = { users: {}, teams: {} };
    state.reviewRequests ??= {};
    state.threads ??= {};
    state.e2ePulls = { pulls: {}, collaborators: { [MAINTAINER]: "write" }, loads: {} };
  });
  return c;
}

export const commitOf = (oid, { rollup = "SUCCESS", pushedAt = minutesAgo(1) } = {}) => ({
  oid,
  pushedAt,
  rollup,
  checks: [{ kind: "CheckRun", name: "build", status: "COMPLETED", conclusion: rollup === "SUCCESS" ? "SUCCESS" : "FAILURE", required: true }],
});

export function openOutsidePull(world, { number = 1, head, draft = false, files = ["src/answer.mjs"] }) {
  world.gh.update((state) => {
    state.reviewRequests[nodeOf(number)] = { draft, requested: [], asked: [], native: [], nativeAfterSeconds: 1, readyAt: null };
    state.e2ePulls.pulls[keyOf(number)] = {
      nodeId: nodeOf(number), number, author: LOGIN, authorAssociation: "FIRST_TIME_CONTRIBUTOR", files, codeowners: null,
      reviewDecision: null, mergeState: "CLEAN", requiredContexts: [], updatedAt: minutesAgo(5), commits: [commitOf(head)], reviews: [], threadIds: [], assignees: [],
    };
    state.mergeQueue ??= {};
    state.mergeQueue[UPSTREAM_SLUG] ??= {};
    state.mergeQueue[UPSTREAM_SLUG][number] = {
      number, url: `https://github.com/${UPSTREAM_SLUG}/pull/${number}`, title: "fix(answer): return 42", state: "OPEN", headRefName: BRANCH, headRefOid: head,
      isInMergeQueue: false, isCrossRepository: true, mergeQueueEntry: null, author: { login: LOGIN },
    };
  });
}

const change = (world, number, edit) => world.gh.update((state) => edit(state.e2ePulls.pulls[keyOf(number)], state));

export const pushHead = (world, number, oid, options = {}) => change(world, number, (pull) => {
  pull.commits.push(commitOf(oid, options));
  pull.updatedAt = minutesAgo(0);
});

export const headOf = (world, number) => world.gh.world().e2ePulls.pulls[keyOf(number)].commits.at(-1).oid;

export const requestChanges = (world, number, { head, at = minutesAgo(2), login = MAINTAINER } = {}) => change(world, number, (pull) => {
  pull.reviews.push({ login, state: "CHANGES_REQUESTED", at, oid: head ?? pull.commits.at(-1).oid, association: "MEMBER" });
  pull.reviewDecision = "CHANGES_REQUESTED";
  pull.mergeState = "BLOCKED";
});

export const openThread = (world, number, { id = THREAD, body = "please rename this so it says what it holds", author = MAINTAINER } = {}) => change(world, number, (pull, state) => {
  state.threads[id] = { repo: UPSTREAM_SLUG, number, isResolved: false, isOutdated: false, comments: [{ id: `${id}-C1`, body, author, association: "MEMBER" }] };
  pull.threadIds.push(id);
});

export const mutationsOf = (world) => world.calls().filter((entry) => entry.graphql?.type === "mutation");

export const mutationsNamed = (world, name) => mutationsOf(world).filter((entry) => entry.graphql.roots.includes(name));
