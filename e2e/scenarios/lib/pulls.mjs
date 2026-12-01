import { answers, ok } from "./cli.mjs";
import { createWorld } from "./world.mjs";

export const SLUG = "acme/widgets";
export const COPILOT = "copilot-pull-request-reviewer[bot]";
export const DIRECTORY = Object.freeze({
  users: Object.freeze({
    dana: { kind: "User", id: "id-dana" },
    kim: { kind: "User", id: "id-kim" },
    owen: { kind: "User", id: "id-owen" },
    asa: { kind: "User", id: "id-asa" },
    "fake-user": { kind: "User", id: "id-fake-user" },
    [COPILOT]: { kind: "Bot", id: "id-copilot" },
  }),
  teams: Object.freeze({ "acme/leads": { id: "team-acme-leads", swap: false, members: ["dana", "kim"] } }),
});

export const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
const oidOf = (word) => word.padEnd(40, "0").slice(0, 40);
const keyOf = (number) => `${SLUG}#${number}`;
const rowOf = (login) => ({ kind: DIRECTORY.users[login].kind, id: DIRECTORY.users[login].id, login });

export function pullWorld(t) {
  const seed = {
    clock: { now: new Date().toISOString(), stepSeconds: 1 },
    reviewDirectory: DIRECTORY,
    reviewRequests: {},
    threads: {},
    e2ePulls: { pulls: {}, collaborators: { dana: "write", kim: "write", owen: "write", asa: "write", "fake-user": "admin" }, loads: {} },
  };
  return createWorld(t, { handlers: ["e2e-pulls"], seed });
}

export const reviewerAnswers = (entries) => entries.flatMap((entry, at) => [
  ...(at === 0 ? [["Q4.2", "other"]] : []),
  ["Q4.3", entry.kind],
  ["Q4.4", undefined, entry.who],
  ["Q4.5", entry.when ?? "always"],
  ...(entry.paths === undefined ? [] : [["Q4.6", undefined, entry.paths.join("\n")]]),
  ["Q4.6.1", at === entries.length - 1 ? "no" : "yes"],
]);

export function reviewProject(t, reviewers = []) {
  const world = pullWorld(t);
  const repo = world.repo(SLUG);
  ok(world.calmer(["init", "--answers", answers(["Q1.1", "pr-only"])], { cwd: repo.dir }), "init with the pull request profile");
  if (reviewers.length > 0) ok(world.calmer(["init", "--answers", answers(["Q4.1", "reviewers"], ...reviewerAnswers(reviewers))], { cwd: repo.dir }), "init with the reviewers");
  return { world, repo };
}

export const pullOf = (world, number) => world.gh.world().e2ePulls.pulls[keyOf(number)];
export const askedOf = (world, number) => world.gh.world().reviewRequests[`PR_e2e_${number}`];

export function commitOf(word, { rollup = "SUCCESS", checks = [{ name: "build", status: "COMPLETED", conclusion: "SUCCESS", required: true }], pushedAt = minutesAgo(1) } = {}) {
  return { oid: oidOf(word), pushedAt, rollup, checks: checks.map((check) => ({ kind: "CheckRun", ...check })) };
}

export function openPull(world, number, { draft = false, author = "fake-user", files = ["src/login.js"], codeowners = null, native = [], head = "a1", headOptions = {}, reviewDecision = null, mergeState = "CLEAN", requiredContexts = [] } = {}) {
  world.gh.update((w) => {
    w.reviewRequests[`PR_e2e_${number}`] = { draft, requested: [], asked: [], native, nativeAfterSeconds: 1, readyAt: null };
    w.e2ePulls.pulls[keyOf(number)] = { nodeId: `PR_e2e_${number}`, number, author, files, codeowners, reviewDecision, mergeState, requiredContexts, updatedAt: minutesAgo(5), commits: [commitOf(head, headOptions)], reviews: [], threadIds: [], assignees: [] };
  });
}

export function change(world, number, edit) {
  world.gh.update((w) => edit(w.e2ePulls.pulls[keyOf(number)], w));
}

export function pushCommit(world, number, word, options = {}) {
  change(world, number, (pull) => {
    pull.commits.push(commitOf(word, options));
    pull.updatedAt = minutesAgo(0);
  });
}

export function review(world, number, { login, state, head, at = minutesAgo(2), association = "MEMBER" }) {
  change(world, number, (pull) => {
    const oid = head === undefined ? pull.commits.at(-1).oid : oidOf(head);
    pull.reviews.push({ login, state, at, oid, association });
  });
}

export function thread(world, number, { id, author, body = "please change this", outdated = false, association = "MEMBER" }) {
  change(world, number, (pull, w) => {
    w.threads[id] = { repo: SLUG, number, isResolved: false, isOutdated: outdated, comments: [{ id: `${id}-C1`, body, author, association }] };
    pull.threadIds.push(id);
  });
}

export function resolveThread(world, id) {
  world.gh.update((w) => { w.threads[id].isResolved = true; });
}

export function request(world, number, { login, at = minutesAgo(1) }) {
  world.gh.update((w) => {
    const asked = w.reviewRequests[`PR_e2e_${number}`];
    asked.requested.push(rowOf(login));
    asked.asked.push({ ...rowOf(login), at });
  });
}

export const writesOf = (world) => world.calls().filter((entry) => entry.graphql?.type === "mutation");
export const mutationsNamed = (world, name) => writesOf(world).filter((entry) => entry.graphql.roots.includes(name));
export const readOnly = (world) => world.gh.update((w) => { w.repos[SLUG].permissions = { admin: false, maintain: false, push: false, triage: false, pull: true }; });
export const waiting = (world, login, count) => world.gh.update((w) => { w.e2ePulls.loads[login] = count; });
