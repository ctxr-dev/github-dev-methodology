import { SANDBOX_SLUG } from "../identity.mjs";
import { checker } from "../kit.mjs";
import { firstLine, restCall } from "../rest.mjs";
import { cleanupRun, seedSandbox, selectRunObjects } from "../sandbox.mjs";

const REPO = `repos/${SANDBOX_SLUG}`;
const FULL_SHA = /^[0-9a-f]{40}$/;

export const seedScenario = (state) => ({
  name: "sandbox: the repository is seeded and the head of its default branch is read",
  run(ctx) {
    const { checks, check } = checker();
    const call = restCall(ctx.gh);
    const seeded = seedSandbox(call);
    check("the repository has a first commit", seeded.ok, seeded.detail);
    const repo = call("GET", REPO);
    state.defaultBranch = repo.ok && typeof repo.data.default_branch === "string" ? repo.data.default_branch : null;
    check("the default branch was read", state.defaultBranch !== null, repo.text);
    const head = state.defaultBranch === null ? null : call("GET", `${REPO}/branches/${encodeURIComponent(state.defaultBranch)}`);
    state.baseSha = head?.ok ? (head.data.commit?.sha ?? null) : null;
    check("the head sha of the default branch was read", FULL_SHA.test(String(state.baseSha)), head?.text);
    const user = call("GET", "user");
    state.login = user.ok ? (user.data.login ?? null) : null;
    check("the login of the agent was read", typeof state.login === "string", user.text);
    return { checks };
  },
});

export const cleanupScenario = (names) => ({
  name: "cleanup: every object of this run is closed or deleted",
  run(ctx) {
    const { checks, check } = checker();
    const call = restCall(ctx.gh);
    const done = cleanupRun(call, names);
    check("the pull requests, issues, branches and labels of this run were closed or deleted", done.failed.length === 0, done.failed.join("; "));
    const pulls = call("GET", `${REPO}/pulls?state=open&per_page=100`);
    const issues = call("GET", `${REPO}/issues?state=open&per_page=100`);
    const left = selectRunObjects({ runId: names.runId, pulls: pulls.ok ? pulls.data : [], issues: issues.ok ? issues.data : [] });
    const open = [...left.pulls, ...left.issues];
    check("no pull request or issue of this run is left open", pulls.ok && issues.ok && open.length === 0, `${firstLine(pulls.text || issues.text)} still open: ${open.join(", ")}`);
    const branches = call("GET", `${REPO}/branches?per_page=100`);
    check("no branch of this run is left", branches.ok && !branches.data.some((branch) => branch.name.includes(names.runId)), branches.text);
    return { checks };
  },
});
