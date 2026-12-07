import { SANDBOX_SLUG, namesOf, newRunId } from "../../e2e/live/identity.mjs";
import { liveShapes } from "../../e2e/live/shapes.mjs";
import { createGuard } from "../helpers/live-guard.mjs";
import { httpError, ok, ruleset } from "./live-fixtures.mjs";

export const RUN = newRunId(new Date(Date.UTC(2026, 11, 5, 14, 30, 0)), () => "a1b2");
export const NAMES = namesOf(RUN);
export const REPO = `repos/${SANDBOX_SLUG}`;
export const BASE = "a".repeat(40);
export const HEAD = "b".repeat(40);
export const MERGED_TIP = "c".repeat(40);
export const PULL = 7;
export const ENTRY = "MQE_kwDOAAAABEntry1";

const graphqlKind = (query) => (query.includes("isInMergeQueue") ? "queue-read" : query.includes("dequeuePullRequest") ? "dequeue" : "entry-read");
const withHeaders = (status, text, body) => ({ status: status < 400 ? 0 : 1, stdout: `HTTP/2.0 ${status} ${text}\r\ncontent-type: application/json\r\n\r\n${JSON.stringify(body)}`, stderr: status < 400 ? "" : `gh: ${text} (HTTP ${status})` });
const answer = (include, status, text, body) => (include ? withHeaders(status, text, body) : status < 400 ? ok(body) : { ...httpError(status, text), stdout: JSON.stringify(body) });

export function queueWorld({ rulesets = [ruleset()], merge = "queue", visibleAfter = 1, dequeue = "ok", tipAfter = BASE } = {}) {
  const calls = [];
  const waits = [];
  const guard = createGuard({ shapes: liveShapes(RUN) });
  const state = { queued: false, merged: false, tip: BASE, queueReads: 0, dequeued: false };
  const created = { refs: [], pull: null, file: null, merge: null, dequeue: null };

  const queueRead = () => {
    state.queueReads += 1;
    const inQueue = state.queued && state.queueReads > visibleAfter;
    const pull = { state: state.merged ? "MERGED" : "OPEN", isInMergeQueue: inQueue, isMergeQueueEnabled: true, mergeQueueEntry: inQueue ? { state: "QUEUED", position: 1, estimatedTimeToMerge: 60 } : null };
    return { data: { repository: { pullRequest: pull } } };
  };

  const graphql = (include, input) => {
    const { query, variables } = JSON.parse(input);
    if (query.includes("isInMergeQueue")) return answer(include, 200, "OK", queueRead());
    if (query.includes("dequeuePullRequest")) {
      created.dequeue = variables.input.id;
      if (dequeue === "fail") return { status: 1, stdout: JSON.stringify({ errors: [{ message: "Could not dequeue the pull request" }] }), stderr: "gh: Could not dequeue the pull request" };
      state.queued = false;
      state.dequeued = true;
      return answer(include, 200, "OK", { data: { dequeuePullRequest: { mergeQueueEntry: { id: ENTRY } } } });
    }
    return answer(include, 200, "OK", { data: { repository: { pullRequest: { mergeQueueEntry: state.queued ? { id: ENTRY } : null } } } });
  };

  const mergeAsync = (include, input) => {
    const body = JSON.parse(input);
    created.merge = body;
    if (body.sha !== HEAD) return answer(include, 409, "Conflict", { message: "Head branch was modified" });
    if (merge === "refuse") return answer(include, 422, "Unprocessable Entity", { message: "Repository rule violations found" });
    if (merge === "direct") {
      state.merged = true;
      state.tip = MERGED_TIP;
    } else state.queued = true;
    return answer(include, 202, "Accepted", { message: "Pull request merge request accepted" });
  };

  const rest = (include, method, path, input) => {
    const body = input === undefined ? null : JSON.parse(input);
    if (method === "GET" && path === `${REPO}/rulesets?per_page=100`) return answer(include, 200, "OK", rulesets.map(({ id, name, target, enforcement }) => ({ id, name, target, enforcement })));
    const detail = /\/rulesets\/(\d+)$/.exec(path);
    if (method === "GET" && detail) return answer(include, 200, "OK", rulesets.find((entry) => String(entry.id) === detail[1]));
    if (method === "GET" && path === `${REPO}/branches/main`) return answer(include, 200, "OK", { commit: { sha: tipAfter === BASE ? state.tip : tipAfter } });
    if (method === "POST" && path === `${REPO}/git/refs`) return (created.refs.push(body), answer(include, 201, "Created", { ref: body.ref }));
    if (method === "PUT" && path === `${REPO}/contents/${NAMES.file}`) return (created.file = body, answer(include, 201, "Created", { commit: { sha: HEAD }, content: { sha: "d".repeat(40) } }));
    if (method === "POST" && path === `${REPO}/pulls`) return (created.pull = body, answer(include, 201, "Created", { number: PULL, node_id: "PR_kwDOAAAABPull01" }));
    if (method === "GET" && path === `${REPO}/pulls/${PULL}`) return answer(include, 200, "OK", { number: PULL, state: "open", merged: state.merged, mergeable: true, head: { sha: HEAD } });
    if (method === "PUT" && path === `${REPO}/pulls/${PULL}/merge-async`) return mergeAsync(include, input);
    return answer(include, 404, "Not Found", { message: "Not Found" });
  };

  const gh = (args, options = {}) => {
    const input = options.input;
    guard.inspect({ argv: args, env: {}, stdin: input ?? "" });
    const include = args.includes("-i");
    const method = args[args.indexOf("-X") + 1];
    const path = args.at(-1);
    calls.push(args[1] === "graphql" ? `graphql ${graphqlKind(JSON.parse(input).query)}` : `${method} ${path}`);
    const result = args[1] === "graphql" ? graphql(include, input) : rest(include, method, path, input);
    const payload = result.stdout.replace(/^HTTP\/\S+ [^\n]*\n[\s\S]*?\r?\n\r?\n/, "");
    if (/^\s*[{[]/.test(payload)) guard.record(JSON.parse(payload));
    return result;
  };

  const wait = async (ms) => void waits.push(ms);
  return { gh, calls, waits, wait, state, created, context: { gh }, sharedState: { defaultBranch: "main", baseSha: BASE } };
}
