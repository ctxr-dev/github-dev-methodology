import { SANDBOX_IDENTITY, SANDBOX_SLUG } from "../identity.mjs";
import { checker, sandboxHost, sandboxTransport } from "../kit.mjs";
import { firstLine, restCall } from "../rest.mjs";
import { readRulesets, standingChecks } from "../rulesets.mjs";
import { FILE_TEXT, base64, isSha, pause, untilFound } from "../support.mjs";

const REPO = `repos/${SANDBOX_SLUG}`;
const ENTRY_QUERY = "query($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) { pullRequest(number: $number) { mergeQueueEntry { id } } } }";
const DEQUEUE = "mutation($input: DequeuePullRequestInput!) { dequeuePullRequest(input: $input) { mergeQueueEntry { id } } }";
const SEED_MISSING = "the seed scenario did not finish";

const outcomeOf = (promise) => promise.then((value) => ({ value }), (error) => ({ error }));
const anyFailed = (checks) => checks.some((entry) => !entry.ok);
const seeded = (state) => isSha(state.baseSha) && typeof state.defaultBranch === "string";

function openPull({ names, state, call, check }) {
  const branch = call("POST", `${REPO}/git/refs`, { ref: `refs/heads/${names.queueBranch}`, sha: state.baseSha });
  check("the queue branch was created at the head of the default branch", branch.ok, firstLine(branch.text));
  if (!branch.ok) return null;
  const file = call("PUT", `${REPO}/contents/${names.file}`, { message: "test: add the run file to the queue branch", content: base64(FILE_TEXT), branch: names.queueBranch });
  const head = file.ok ? (file.data.commit?.sha ?? null) : null;
  check("the run file was committed to the queue branch", isSha(head), firstLine(file.text));
  if (!isSha(head)) return null;
  const body = `${names.marker}\nA run-tagged pull request that the live end-to-end run queues and dequeues. It is never merged.`;
  const opened = call("POST", `${REPO}/pulls`, { title: names.title("merge queue"), head: names.queueBranch, base: state.defaultBranch, body });
  const number = opened.ok ? opened.data.number : null;
  check("the pull request was opened against the default branch", Number.isInteger(number), firstLine(opened.text));
  return Number.isInteger(number) ? { number, head } : null;
}

async function settle({ pull, call, check, wait }) {
  const settled = await untilFound(() => call("GET", `${REPO}/pulls/${pull.number}`), (answer) => !answer.ok || answer.data.mergeable !== null, wait);
  const ready = settled.ok && settled.data.head.sha === pull.head && settled.data.mergeable === true;
  check("the pull request reports its head and is mergeable", ready, firstLine(settled.text || JSON.stringify(settled.data)));
  return ready;
}

async function dequeue({ ctx, host, ref, check, wait }) {
  const transport = sandboxTransport(ctx.gh);
  const read = await outcomeOf(transport.graphql(ENTRY_QUERY, { owner: SANDBOX_IDENTITY.owner, name: SANDBOX_IDENTITY.repo, number: ref.number }));
  const id = read.value?.body?.data?.repository?.pullRequest?.mergeQueueEntry?.id;
  check("the queue entry of the pull request was read with its id", typeof id === "string", firstLine(read.error?.message ?? "the pull request has no queue entry"));
  if (typeof id !== "string") return;
  const removed = await outcomeOf(transport.graphql(DEQUEUE, { input: { id } }));
  check("the pull request was dequeued with the id of its entry", removed.error === undefined, firstLine(removed.error?.message ?? ""));
  const after = await untilFound(() => host.queue(ref), (answer) => answer.state !== "enqueued", wait);
  check("the pull request left the merge queue and is still open", after.state === "open", JSON.stringify(after));
}

async function queueAndDequeue({ names, state, ctx, check, wait }) {
  const call = restCall(ctx.gh);
  const pull = openPull({ names, state, call, check });
  if (pull === null || !(await settle({ pull, call, check, wait }))) return;
  const host = sandboxHost(ctx.gh);
  const ref = { number: pull.number };
  const accepted = call("PUT", `${REPO}/pulls/${pull.number}/merge-async`, { sha: pull.head, merge_method: "squash" });
  check("merge-async accepted the sha of the head", accepted.ok, firstLine(accepted.text));
  if (!accepted.ok) return;
  const queued = await untilFound(() => host.queue(ref), (answer) => answer.state !== "open", wait);
  const inQueue = queued.state === "enqueued" && queued.enabled === true && Number.isInteger(queued.entry?.position);
  check("the pull request is in the merge queue with a position", inQueue, JSON.stringify(queued));
  if (inQueue) await dequeue({ ctx, host, ref, check, wait });
  const tip = call("GET", `${REPO}/branches/${encodeURIComponent(state.defaultBranch)}`);
  check("the default branch did not move", tip.ok && tip.data.commit.sha === state.baseSha, firstLine(tip.text));
}

export const rulesetsScenario = (state) => ({
  name: "rulesets: the standing ruleset is listed and holds a squash merge queue",
  run(ctx) {
    const { checks, check } = checker();
    if (typeof state.defaultBranch !== "string") {
      check("the seed scenario read the default branch", false, SEED_MISSING);
      return { checks };
    }
    const read = readRulesets(restCall(ctx.gh));
    if (read.gated) return { unavailable: read.detail };
    check("the rulesets of the sandbox were read", read.ok, read.detail);
    if (read.ok) standingChecks({ rulesets: read.rulesets, defaultBranch: state.defaultBranch, check });
    return { checks };
  },
});

export const mergeQueueScenario = (names, state, { wait = pause } = {}) => ({
  name: "merge queue: a pull request is queued by the standing ruleset, read as queued and dequeued",
  async run(ctx) {
    const { checks, check } = checker();
    if (!seeded(state)) {
      check("the seed scenario read the head of the default branch", false, SEED_MISSING);
      return { checks };
    }
    const read = readRulesets(restCall(ctx.gh));
    if (read.gated) return { unavailable: read.detail };
    check("the rulesets of the sandbox were read", read.ok, read.detail);
    if (read.ok) standingChecks({ rulesets: read.rulesets, defaultBranch: state.defaultBranch, check });
    if (anyFailed(checks)) return { checks };
    try {
      await queueAndDequeue({ names, state, ctx, check, wait });
    } catch (error) {
      check("every step of the scenario ran", false, firstLine(error.message));
    }
    return { checks };
  },
});
