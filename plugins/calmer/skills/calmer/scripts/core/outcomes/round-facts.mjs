import { computeOutcomes } from "../outcomes.mjs";
import { planRerequests } from "../round.mjs";

const BOT_KINDS = Object.freeze(["bot", "app"]);
const UNDO = Object.freeze({ reply: "undo: delete that comment on the pull request", resolve: "undo: reopen that thread", "re-request": "undo: remove that reviewer from the pull request", "re-run": "undo: cancel that run" });

export const threadState = (thread) => (thread.resolved ? "resolved" : thread.outdated ? "outdated" : "unresolved");
export const undoOf = (step) => UNDO[step.split(" ")[0]];
export const splitStep = (step) => [step.split(" ")[0], step.split(" ").slice(1).join(" ")];

export const touchOf = (step) => {
  const [verb, target] = splitStep(step);
  const text = { reply: "reply to thread ", resolve: "resolve thread ", "re-request": "re-request ", "re-run": "re-run check run " }[verb] + target;
  return { type: "remote", ref: text };
};

function closings({ snapshot, composed, resolvePersonThreads }) {
  const kinds = new Map(composed.map((item) => [item.thread, item.kind]));
  const wanted = (thread) => {
    const kind = kinds.get(thread.id);
    if (thread.resolved === true || kind === "not_changed") return false;
    if (BOT_KINDS.includes(thread.author?.kind)) return kinds.has(thread.id) && thread.outdated === true;
    return resolvePersonThreads === true && kind === "fixed";
  };
  return snapshot.threads.filter(wanted).map((thread) => thread.id).sort();
}

export function roundFacts({ snapshot, repo, pull, composed, runs, reviewers, policy, now, resolvePersonThreads }) {
  const outcomes = computeOutcomes({ snapshot, reviewers, policy, now, overrides: policy.overrides ?? [] });
  const answered = new Set(composed.map((item) => item.thread));
  const asIfSent = { ...snapshot, threads: snapshot.threads.map((thread) => (answered.has(thread.id) ? { ...thread, lastAuthor: snapshot.author } : thread)) };
  const plan = planRerequests(asIfSent, outcomes, { ...policy, reviewers });
  const asked = [...plan.userLogins, ...plan.botLogins, ...plan.teamSlugs];
  const failedRuns = runs.filter((run) => run.state === "completed" && run.failureClass === "infra" && run.attempt === 1 && Number.isInteger(run.runId)).map((run) => String(run.runId)).sort();
  const closing = closings({ snapshot, composed, resolvePersonThreads });
  const steps = [...composed.map((item) => "reply " + item.thread), ...closing.map((id) => "resolve " + id), ...asked.map((login) => "re-request " + login), ...failedRuns.map((id) => "re-run " + id)];
  const threads = snapshot.threads.map((thread) => ({ id: thread.id, state: threadState(thread), lastAuthor: thread.lastAuthor?.login ?? null })).sort((a, b) => a.id.localeCompare(b.id));
  return { plan, facts: { repo, pull, headSha: snapshot.headSha, threads, replies: composed.map((item) => item.text), reviewers: asked, failedRuns, steps } };
}

const clock = (iso) => {
  const date = new Date(iso);
  return String(date.getHours()).padStart(2, "0") + ":" + String(date.getMinutes()).padStart(2, "0");
};

const section = (title, items, count = items.length) => (items.length === 0 ? [] : ["", "**" + title + " (" + count + ")**", ...items]);

export function previewLines(preview) {
  const finger = preview.digest.slice(0, 8);
  const until = clock(preview.expires_at);
  const owners = new Map(preview.threads.map((thread) => [thread.id, thread.lastAuthor ?? "someone"]));
  const replySteps = preview.steps.filter((step) => step.startsWith("reply ")).map((step) => step.slice(6));
  const replies = preview.replies.flatMap((text, index) => [(index + 1) + ". To " + owners.get(replySteps[index]) + ", on thread " + replySteps[index] + ".", "   Reply: " + text]);
  const stepsOf = (verb) => preview.steps.filter((step) => step.startsWith(verb + " ")).map((step) => "- " + step.slice(verb.length + 1));
  return [
    "**Preview " + preview.id + ", fingerprint " + finger + ", valid until " + until + " (30 minutes)**",
    ...section("Replies", replies, replySteps.length),
    ...section("Bot threads to close", stepsOf("resolve")),
    ...section("Reviewers to ask again", stepsOf("re-request")),
    ...section("Checks to run again", stepsOf("re-run")),
    "",
    "**End of preview " + preview.id + ".** Fingerprint " + finger + ", valid until " + until + ". Nothing has been sent.",
  ];
}
