const REQUEST = "mutation($id: ID!, $users: [String!], $bots: [String!], $teams: [String!], $union: Boolean) { requestReviewsByLogin(input: {pullRequestId: $id, userLogins: $users, botLogins: $bots, teamSlugs: $teams, union: $union}) { clientMutationId } }";
const READY = "mutation($id: ID!) { markPullRequestReadyForReview(input: {pullRequestId: $id}) { clientMutationId } }";
const UPGRADE = /upgrade your plan/i;
const GROUPS = Object.freeze(["userLogins", "botLogins", "teamSlugs"]);

export class ReviewRequestError extends Error {
  constructor(message, state) {
    super(message);
    this.name = "ReviewRequestError";
    this.state = state;
  }
}

const listOf = (wanted, group) => wanted[group] ?? [];

function classify(error) {
  if (error?.status === 403 && UPGRADE.test(String(error.message))) return { unavailable: true, reason: "the plan of this repository does not allow this request" };
  if (error?.status === 403) throw new ReviewRequestError(`unreadable: ${error.message}`, "unreadable");
  throw error;
}

export async function requestReviews(graphql, pullRequestId, wanted) {
  if (wanted.ready === true) await graphql(READY, { id: pullRequestId });
  const names = GROUPS.flatMap((group) => listOf(wanted, group));
  if (names.length === 0) return { requested: [], unavailable: false };
  try {
    await graphql(REQUEST, { id: pullRequestId, users: listOf(wanted, "userLogins"), bots: listOf(wanted, "botLogins"), teams: listOf(wanted, "teamSlugs"), union: true });
  } catch (error) {
    return { requested: [], ...classify(error) };
  }
  return { requested: names, unavailable: false };
}
