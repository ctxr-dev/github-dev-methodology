import { readFileSync } from "node:fs";

const freeze = (value) => {
  if (value !== null && typeof value === "object") for (const inner of Object.values(value)) freeze(inner);
  return Object.freeze(value);
};

export const mapping = freeze(JSON.parse(readFileSync(new URL("./mapping.json", import.meta.url), "utf8")));

export class UnmappedValue extends Error {
  constructor(group, value) {
    super(`calmer: github sent ${JSON.stringify(value)} for ${group}, which mapping.json does not hold`);
    this.name = "UnmappedValue";
    this.group = group;
    this.value = value;
  }
}

export function mapEnum(group, value) {
  const entry = Object.hasOwn(mapping.enums, group) ? mapping.enums[group] : undefined;
  if (entry === undefined) throw new UnmappedValue(group, value);
  if ((value === null || value === undefined) && entry.absent !== undefined) return entry.absent;
  if (typeof value !== "string" || !Object.hasOwn(entry.values, value)) throw new UnmappedValue(group, value);
  return entry.values[value];
}

export const botLogin = (login) => (login.endsWith(mapping.botSuffix) ? login : `${login}${mapping.botSuffix}`);

export function personOf(actor, { association = "NONE", writeAccess = false } = {}) {
  const typename = actor?.__typename ?? "User";
  const login = String(actor?.login ?? "");
  const bot = typename === "Bot" || login.endsWith(mapping.botSuffix);
  const named = bot ? botLogin(login) : login;
  const kind = bot ? "bot" : Object.hasOwn(mapping.actorKinds, typename) ? mapping.actorKinds[typename] : "unknown";
  return { id: actor?.id ?? named, login: named, kind, association: mapEnum("CommentAuthorAssociation", association), writeAccess: writeAccess === true };
}

export function failureClassOf({ result, summary = "" }) {
  if (result === "timed_out" || result === "cancelled") return "infra";
  if (result !== "failure") return null;
  const text = String(summary).toLowerCase();
  return mapping.failure.lostRunner.some((phrase) => text.includes(phrase)) ? "infra" : "test";
}

export function checkOf(raw) {
  if (raw.__typename === "StatusContext") {
    const result = mapEnum("StatusState/result", raw.state);
    return { name: raw.context, required: raw.isRequired === true, state: mapEnum("StatusState/state", raw.state), result, attempt: null, failureClass: failureClassOf({ result }) };
  }
  const result = raw.conclusion === null || raw.conclusion === undefined ? null : mapEnum("CheckConclusionState", raw.conclusion);
  const attempt = raw[mapping.attempt.from];
  return {
    name: raw.name,
    required: raw.isRequired === true,
    state: mapEnum("CheckStatusState", raw.status),
    result,
    [mapping.attempt.to]: Number.isInteger(attempt) ? attempt : null,
    failureClass: result === null ? null : failureClassOf({ result, summary: raw.summary }),
  };
}

const SHA = /^[0-9a-f]{7,64}$/i;
const whole = (value) => Number.isInteger(value) && value >= 1;
const encodePath = (path) => String(path).split("/").map(encodeURIComponent).join("/");

export function createRefUrl({ host, owner, repo }) {
  const base = `https://${host}/${owner}/${repo}`;
  const sha = (value) => {
    if (!SHA.test(String(value))) throw new TypeError("calmer: a commit reference needs a hexadecimal sha");
    return String(value).toLowerCase();
  };
  const number = (value) => {
    if (!whole(value)) throw new TypeError("calmer: a pull request or issue reference needs a whole number");
    return value;
  };
  return (ref) => {
    switch (ref?.kind) {
      case "commit": return `${base}/commit/${sha(ref.sha)}`;
      case "file": return `${base}/blob/${sha(ref.sha)}/${encodePath(ref.path)}#L${number(ref.line)}`;
      case "pull": return `${base}/pull/${number(ref.number)}`;
      case "issue": return `${base}/issues/${number(ref.number)}`;
      default: throw new TypeError(`calmer: refUrl does not know the kind ${JSON.stringify(ref?.kind)}`);
    }
  };
}

const REPLY = "mutation($input: AddPullRequestReviewThreadReplyInput!){addPullRequestReviewThreadReply(input: $input){comment{id url}}}";
const RESOLVE = "mutation($input: ResolveReviewThreadInput!){resolveReviewThread(input: $input){thread{id isResolved}}}";
const text = (value, what) => {
  if (typeof value !== "string" || value.trim() === "") throw new TypeError(`calmer: ${what} must be a non-empty string`);
  return value;
};

export function createChangeHost({ transport, identity, parts = {} }) {
  const repoPath = `repos/${identity.owner}/${identity.repo}`;
  return {
    refUrl: createRefUrl(identity),
    async reply({ threadId, body }) {
      const { body: answer } = await transport.graphql(REPLY, { input: { pullRequestReviewThreadId: text(threadId, "the thread id"), body: text(body, "the reply") } });
      const comment = answer.data.addPullRequestReviewThreadReply.comment;
      return { posted: true, id: comment.id, url: comment.url };
    },
    async resolveThread({ threadId }) {
      const { body: answer } = await transport.graphql(RESOLVE, { input: { threadId: text(threadId, "the thread id") } });
      if (answer.data.resolveReviewThread.thread.isResolved !== true) throw new Error("calmer: github did not resolve the thread");
      return { resolved: true };
    },
    async rerunChecks({ runId }) {
      if (!whole(runId)) throw new TypeError("calmer: a run id is a whole number");
      await transport.rest("POST", `${repoPath}/actions/runs/${runId}/rerun-failed-jobs`);
      return { rerun: true };
    },
    async checks({ sha }) {
      if (!SHA.test(String(sha))) throw new TypeError("calmer: checks need a hexadecimal sha");
      const { body } = await transport.rest("GET", `${repoPath}/commits/${sha}/check-runs?per_page=100`);
      return body.check_runs.map((run) => checkOf({ __typename: "CheckRun", name: run.name, status: String(run.status).toUpperCase(), conclusion: run.conclusion === null ? null : String(run.conclusion).toUpperCase(), summary: run.output?.summary ?? "", [mapping.attempt.from]: run[mapping.attempt.from] }));
    },
    ...parts,
  };
}
