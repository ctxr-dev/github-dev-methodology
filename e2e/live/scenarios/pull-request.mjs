import { MergeRefused } from "../../../plugins/calmer/skills/calmer/scripts/providers/github/merge.mjs";
import { SANDBOX_SLUG } from "../identity.mjs";
import { runSteps, sandboxHost } from "../kit.mjs";
import { firstLine, restCall } from "../rest.mjs";

const REPO = `repos/${SANDBOX_SLUG}`;
const FULL_SHA = /^[0-9a-f]{40}$/;
const POLL_ATTEMPTS = 30;
const POLL_GAP_MS = 2000;
const FILE_TEXT = "A run-tagged file for the Calmer live end-to-end run.\nIt reaches a run-tagged branch only.\n";
const base64 = (text) => Buffer.from(text).toString("base64");
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const threadsOf = (snapshot) => snapshot.threads ?? snapshot.review?.threads ?? [];
const sha = (value) => FULL_SHA.test(String(value));

async function untilFound(read, found) {
  let latest = await read();
  for (let attempt = 1; attempt < POLL_ATTEMPTS && !found(latest); attempt += 1) {
    await pause(POLL_GAP_MS);
    latest = await read();
  }
  return latest;
}

function openPull({ names, state, call, check }) {
  const branches = [names.baseBranch, names.headBranch].map((branch) => call("POST", `${REPO}/git/refs`, { ref: `refs/heads/${branch}`, sha: state.baseSha }));
  check("the base and head branches were created at the head of the default branch", branches.every((made) => made.ok), branches.map((made) => firstLine(made.text)).join("; "));
  if (!branches.every((made) => made.ok)) return false;
  const file = call("PUT", `${REPO}/contents/${names.file}`, { message: "test: add the run file", content: base64(FILE_TEXT), branch: names.headBranch });
  state.headSha = file.ok ? (file.data.commit?.sha ?? null) : null;
  state.blobSha = file.ok ? (file.data.content?.sha ?? null) : null;
  check("the run file was committed to the head branch", sha(state.headSha), firstLine(file.text));
  const pull = call("POST", `${REPO}/pulls`, { title: names.title("pr loop"), head: names.headBranch, base: names.baseBranch, body: `${names.marker}\nA run-tagged pull request that the live end-to-end run reads, reviews and merges.` });
  state.pull = pull.ok ? pull.data.number : null;
  check("the pull request was opened against the run-tagged base", Number.isInteger(state.pull), firstLine(pull.text));
  return Number.isInteger(state.pull) && sha(state.headSha);
}

async function reviewLoop({ names, state, ctx, call, check }) {
  const review = call("POST", `${REPO}/pulls/${state.pull}/reviews`, { event: "COMMENT", commit_id: state.headSha, body: "A review of the live run.", comments: [{ path: names.file, line: 1, side: "RIGHT", body: "A review thread of the live run." }] });
  check("a review with one inline comment was posted", review.ok, firstLine(review.text));
  const host = sandboxHost(ctx.gh);
  const ref = { number: state.pull };
  const read = () => host.snapshot(ref, { pull: true, stack: true });
  const first = await untilFound(read, (shot) => threadsOf(shot).length > 0);
  check("the snapshot reads the files and commits of the pull request", first.pull.files.some((entry) => entry.path === names.file) && first.pull.commits.some((entry) => entry.sha === state.headSha), JSON.stringify(first.pull.files));
  check("the snapshot reads the run-tagged base branch", first.pull.base === names.baseBranch, first.pull.base);
  check("the snapshot reads the stack state of an unstacked pull request", first.stack !== undefined);
  const thread = threadsOf(first)[0];
  check("the snapshot reads the review thread as unresolved", thread !== undefined && thread.resolved === false, JSON.stringify(thread));
  if (thread === undefined) return;
  const reply = await host.reply(ref, thread.id, "The live run answers the thread.");
  check("the reply was posted to the thread", reply.posted === true);
  const resolved = await host.resolveThread(ref, thread.id);
  check("the thread was resolved", resolved.resolved === true);
  const after = await untilFound(read, (shot) => threadsOf(shot).find((entry) => entry.id === thread.id)?.resolved === true);
  check("the next snapshot reads the thread as resolved", threadsOf(after).find((entry) => entry.id === thread.id)?.resolved === true);
}

export const prLoopScenario = (names, state) => ({
  name: "pr loop: a pull request is opened, read, reviewed, answered and resolved",
  run: (ctx) => runSteps(async (check) => {
    if (!sha(state.baseSha)) {
      check("the sandbox scenario read the head sha of the default branch", false, "the sandbox scenario did not finish");
      return;
    }
    const call = restCall(ctx.gh);
    if (openPull({ names, state, call, check })) await reviewLoop({ names, state, ctx, call, check });
  }),
});

const mergedAnswer = (answer) => answer.ok && answer.data.merged === true;

export const mergeAsyncScenario = (names, state) => ({
  name: "merge-async: a stale sha is refused and the sha of the head merges the pull request",
  run: (ctx) => runSteps(async (check) => {
    if (!Number.isInteger(state.pull) || !sha(state.headSha) || typeof state.blobSha !== "string") {
      check("the pr loop scenario opened a pull request and committed its file", false, "the pr loop scenario did not finish");
      return;
    }
    const call = restCall(ctx.gh);
    const host = sandboxHost(ctx.gh);
    const ref = { number: state.pull };
    const pullPath = `${REPO}/pulls/${state.pull}`;
    const moved = call("PUT", `${REPO}/contents/${names.file}`, { message: "test: move the head of the run branch", content: base64(`${FILE_TEXT}A second commit moves the head.\n`), branch: names.headBranch, sha: state.blobSha });
    const newHead = moved.ok ? (moved.data.commit?.sha ?? null) : null;
    check("a second commit moved the head of the run branch", sha(newHead) && newHead !== state.headSha, firstLine(moved.text));
    if (!sha(newHead)) return;
    const settled = await untilFound(() => call("GET", pullPath), (answer) => answer.ok && answer.data.head.sha === newHead);
    check("the pull request reports the new head sha", settled.ok && settled.data.head.sha === newHead, firstLine(settled.text));
    const stale = await host.merge(ref, { sha: state.headSha, method: "squash" }).then(() => null, (error) => error);
    check("merge-async refuses the sha of the old head", stale instanceof MergeRefused, stale === null ? "the old sha was accepted" : firstLine(stale.message));
    const fresh = await host.merge(ref, { sha: newHead, method: "squash" }).then((answer) => ({ answer }), (error) => ({ error }));
    check("merge-async accepted the sha of the new head", fresh.answer?.accepted === true, firstLine(fresh.error?.message ?? "no answer"));
    if (fresh.error !== undefined) return;
    const done = await untilFound(() => call("GET", pullPath), mergedAnswer);
    check("the pull request is merged into the run-tagged base", mergedAnswer(done) && done.data.base.ref === names.baseBranch, firstLine(done.text));
    const head = call("GET", `${REPO}/branches/${encodeURIComponent(state.defaultBranch)}`);
    check("the default branch did not move", head.ok && head.data.commit.sha === state.baseSha, firstLine(head.text));
  }),
});
