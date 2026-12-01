import { graphqlOk } from "../../../../tests/helpers/fake-gh/routes.mjs";

export const operation = "e2e-scope";

const DAY_MS = 86_400_000;
const WAIT_DAYS_AGO = 20;
const check = (name) => ({ __typename: "CheckRun", name, conclusion: "SUCCESS", isRequired: true });

const own = (headRepository) => ({
  headRefName: "feat/x", headRefOid: "abc1234def5678", title: "Add x", headRepository, baseRepository: "acme/widgets",
  author: { __typename: "User", login: "fake-user" }, message: "feat: x", checks: [], reviews: [],
});

const bot = (author) => ({
  headRefName: "dependabot/npm/x", headRefOid: "abc1234def5678", title: "Bump x from 1.2.3 to 1.2.4", headRepository: "acme/widgets", baseRepository: "acme/widgets",
  author, message: "Bump x\n\nupdate-type: version-update:semver-patch", checks: [check("build"), check("test")], reviews: [{ author: { login: "alice" }, state: "APPROVED" }],
});

export const VARIANTS = Object.freeze({
  "own-in": own("acme/widgets"),
  "own-out": own("fork/widgets"),
  "bot-in": bot({ __typename: "Bot", login: "dependabot" }),
  "bot-out": bot({ __typename: "User", login: "alice" }),
});

export const match = (request) => request.graphql?.operation === "ChangeHostScope";

function pullNode(facts) {
  const pushed = new Date(Date.now() - WAIT_DAYS_AGO * DAY_MS).toISOString();
  return {
    __typename: "PullRequest",
    headRefName: facts.headRefName,
    headRefOid: facts.headRefOid,
    title: facts.title,
    headRepository: { nameWithOwner: facts.headRepository },
    baseRepository: { nameWithOwner: facts.baseRepository },
    author: facts.author,
    commits: { nodes: [{ commit: { message: facts.message, committedDate: pushed, pushedDate: pushed, statusCheckRollup: { contexts: { nodes: facts.checks } } } }] },
    timelineItems: { nodes: [] },
    reviews: { nodes: facts.reviews },
  };
}

export function handle(request, world) {
  const facts = VARIANTS[world.e2eScope?.variant];
  const found = facts === undefined ? null : pullNode(facts);
  return graphqlOk({ viewer: { login: world.viewer.login }, repository: { defaultBranchRef: { name: "main" }, issueOrPullRequest: found } });
}
