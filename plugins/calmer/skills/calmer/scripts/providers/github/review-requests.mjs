const REQUEST = "mutation($input: RequestReviewsByLoginInput!) { requestReviewsByLogin(input: $input) { clientMutationId } }";
const READY = "mutation($input: MarkPullRequestReadyForReviewInput!) { markPullRequestReadyForReview(input: $input) { clientMutationId } }";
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
  if (wanted.ready === true) await graphql(READY, { input: { pullRequestId } });
  const names = GROUPS.flatMap((group) => listOf(wanted, group));
  if (names.length === 0) return { requested: [], unavailable: false };
  try {
    await graphql(REQUEST, { input: { pullRequestId, userLogins: listOf(wanted, "userLogins"), botLogins: listOf(wanted, "botLogins"), teamSlugs: listOf(wanted, "teamSlugs"), union: true } });
  } catch (error) {
    return { requested: [], ...classify(error) };
  }
  return { requested: names, unavailable: false };
}
