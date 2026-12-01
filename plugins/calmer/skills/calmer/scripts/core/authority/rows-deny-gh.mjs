import { decidingField, readApi } from "./gh-api.mjs";
import { deny } from "./reasons.mjs";
import { ghReadings, hasNamed } from "./rows-kit.mjs";

const REPO = "repos/[^/]+/[^/]+";
const ROUTES = {
  reviewCreate: new RegExp(`^${REPO}/pulls/[^/]+/reviews$`),
  reviewSubmit: new RegExp(`^${REPO}/pulls/[^/]+/reviews/[^/]+/events$`),
  reviewDismiss: new RegExp(`^${REPO}/pulls/[^/]+/reviews/[^/]+/dismissals$`),
  reviewDelete: new RegExp(`^${REPO}/pulls/[^/]+/reviews/[^/]+$`),
  commentEdit: new RegExp(`^${REPO}/(?:issues|pulls)/comments/[^/]+$`),
  pendingDeployments: new RegExp(`^${REPO}/actions/runs/[^/]+/pending_deployments$`),
  ruleset: new RegExp(`^(?:${REPO}|orgs/[^/]+)/rulesets/[^/]+$`),
  protection: new RegExp(`^${REPO}/branches/.+/protection(?:/.*)?$`),
};

const MUTATIONS = {
  dismiss: /\bdismissPullRequestReview\b/,
  review: /\b(?:addPullRequestReview|submitPullRequestReview)\b/,
  comment: /\b(?:updateIssueComment|deleteIssueComment|updatePullRequestReviewComment|deletePullRequestReviewComment|updatePullRequestReview|deletePullRequestReview|minimizeComment|unminimizeComment)\b/,
  barrier: /\b(?:approveDeployments|deleteRepositoryRuleset|deleteBranchProtectionRule|updateRepositoryRuleset)\b/,
};

const SENTENCES = {
  reviewApprove: "Approving or dismissing a review says that a person has checked the work, and an agent is not that person.",
  commentEdit: "This would change or delete a comment that is already on GitHub. Others may have read it, and the record of the discussion would change.",
  barrier: "Calmer does not let an agent approve a deployment or remove or switch off a ruleset or a branch protection. Do it yourself in the GitHub settings in your browser.",
  apiUnreadable: "Calmer cannot read the text that decides what this gh api call does (built by the shell, read from standard input, or a file that is missing or over 1 MB). One reading of it would approve a review, edit a comment or switch off a ruleset. Write it out in the command or in a small file.",
};

function graphqlRules(api) {
  const query = decidingField(api, "query");
  if (query === null) return [];
  if (!query.readable) return ["api-unreadable"];
  const variables = [...api.fields.values()].filter((field) => field.name !== "query").map((field) => field.text);
  const rules = [];
  if (MUTATIONS.dismiss.test(query.text)) rules.push("review-approve");
  if (MUTATIONS.review.test(query.text) && (/\bAPPROVE\b/.test(query.text) || variables.includes("APPROVE"))) rules.push("review-approve");
  if (MUTATIONS.comment.test(query.text)) rules.push("comment-edit");
  if (MUTATIONS.barrier.test(query.text)) rules.push("barrier");
  return rules;
}

function eventRules(api) {
  const event = decidingField(api, "event");
  if (event === null) return [];
  if (!event.readable) return ["api-unreadable"];
  return event.text.trim().toUpperCase() === "APPROVE" ? ["review-approve"] : [];
}

function rulesetRules(api) {
  const enforcement = decidingField(api, "enforcement");
  if (enforcement === null) return [];
  if (!enforcement.readable) return ["api-unreadable"];
  return ["disabled", "evaluate"].includes(enforcement.text.trim().toLowerCase()) ? ["barrier"] : [];
}

function restRules(api) {
  const { endpoint, method } = api;
  const rules = [];
  if (method === "PUT" && ROUTES.reviewDismiss.test(endpoint)) rules.push("review-approve");
  if (method === "POST" && (ROUTES.reviewCreate.test(endpoint) || ROUTES.reviewSubmit.test(endpoint))) rules.push(...eventRules(api));
  if ((method === "PATCH" || method === "DELETE") && ROUTES.commentEdit.test(endpoint)) rules.push("comment-edit");
  if (method === "DELETE" && ROUTES.reviewDelete.test(endpoint)) rules.push("comment-edit");
  if (method === "POST" && ROUTES.pendingDeployments.test(endpoint)) rules.push("barrier");
  if (method === "DELETE" && (ROUTES.ruleset.test(endpoint) || ROUTES.protection.test(endpoint))) rules.push("barrier");
  if ((method === "PUT" || method === "PATCH") && ROUTES.ruleset.test(endpoint)) rules.push(...rulesetRules(api));
  return rules;
}

const apiRules = (unit, context) =>
  ghReadings(unit)
    .filter(({ command }) => command.canonical === "api")
    .flatMap(({ command }) => {
      const api = readApi(command, context);
      return api.endpoint === "graphql" ? graphqlRules(api) : restRules(api);
    });

const byCommand = (unit, canonicals, ...names) => ghReadings(unit).some(({ command }) => canonicals.includes(command.canonical) && hasNamed(command, ...names));

export const rows = [
  {
    id: "review-approve",
    match: (unit, context) => (byCommand(unit, ["pr review"], "approve") || apiRules(unit, context).includes("review-approve") ? deny("review-approve", SENTENCES.reviewApprove) : null),
  },
  {
    id: "comment-edit",
    match: (unit, context) => (byCommand(unit, ["pr comment", "issue comment"], "edit-last", "delete-last") || apiRules(unit, context).includes("comment-edit") ? deny("comment-edit", SENTENCES.commentEdit) : null),
  },
  {
    id: "barrier",
    match: (unit, context) => (apiRules(unit, context).includes("barrier") ? deny("barrier", SENTENCES.barrier) : null),
  },
  {
    id: "api-unreadable",
    match: (unit, context) => (apiRules(unit, context).includes("api-unreadable") ? deny("api-unreadable", SENTENCES.apiUnreadable) : null),
  },
];
