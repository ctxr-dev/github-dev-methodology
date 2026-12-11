import { graphqlHandler } from "../../../../tests/helpers/fake-gh/gql-handler.mjs";

export const operation = "e2e-scope";
export const ANY_NUMBER = "*";

const NAME = "ChangeHostScope";
const DAY_MS = 86_400_000;

const store = (world) => (world.scopePulls ??= {});

export function seedScopePull(world, slug, number, pull) {
  (store(world)[slug] ??= {})[number] = pull;
}

function pullNode(pull) {
  const pushed = new Date(Date.now() - pull.pushedDaysAgo * DAY_MS).toISOString();
  return {
    __typename: "PullRequest",
    headRefName: pull.headRef, headRefOid: pull.headSha, title: pull.title,
    headRepository: { nameWithOwner: pull.headSlug ?? pull.slug }, baseRepository: { nameWithOwner: pull.slug },
    author: { __typename: pull.authorType ?? "Bot", login: pull.authorLogin },
    commits: { nodes: [{ commit: { message: pull.commitMessage, committedDate: pushed, pushedDate: pushed, checkSuites: { nodes: [{ createdAt: pushed, push: { nextSha: pull.headSha } }] }, statusCheckRollup: { contexts: { nodes: pull.checks.map((check) => ({ __typename: "CheckRun", name: check.name, conclusion: check.conclusion, isRequired: check.required })) } } } }] },
    timelineItems: { nodes: [] },
    reviews: { nodes: pull.reviews.map((review) => ({ author: { login: review.login }, state: review.state })) },
  };
}

const graphql = graphqlHandler({
  operation: NAME,
  roots: ["viewer", "repository"],
  resolve(root, { world, args, request }) {
    if (root === "viewer") return { value: { login: world.viewer.login } };
    const slug = `${args.owner}/${args.name}`;
    const record = world.repos?.[slug];
    if (record === undefined) return { error: { type: "NOT_FOUND", message: `Could not resolve to a Repository with the name '${slug}'.` } };
    const pull = store(world)[slug]?.[request.graphql.variables.number] ?? store(world)[slug]?.[ANY_NUMBER];
    const found = pull === undefined ? null : pullNode({ ...pull, slug });
    return { value: { defaultBranchRef: { name: record.default_branch }, issueOrPullRequest: found } };
  },
});

export const match = (request) => request.kind === "graphql" && request.graphql?.operation === NAME && graphql.match(request);
export const handle = (request, world, context) => graphql.handle(request, world, context);
