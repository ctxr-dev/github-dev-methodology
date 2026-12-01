import { graphqlHandler } from "../gql-handler.mjs";

export const operation = "mark-ready";

const NOT_FOUND = { type: "NOT_FOUND", message: "Could not resolve to a PullRequest with the requested id." };

export function materialize(world, pull) {
  const waiting = pull.native ?? [];
  if (pull.readyAt === null || pull.readyAt === undefined || waiting.length === 0) return;
  const due = Date.parse(pull.readyAt) + (pull.nativeAfterSeconds ?? 1) * 1000;
  if (Date.parse(world.clock.now) < due) return;
  for (const owner of waiting.splice(0)) {
    pull.requested.push(owner);
    pull.asked.push({ ...owner, at: new Date(due).toISOString() });
  }
}

const handler = graphqlHandler({
  operation, type: "mutation", roots: ["markPullRequestReadyForReview"],
  resolve(root, { world, args }) {
    const pull = world.reviewRequests?.[args.input?.pullRequestId];
    if (pull === undefined) return { error: NOT_FOUND };
    if (pull.draft) {
      pull.draft = false;
      pull.readyAt = world.clock.now;
    }
    return { value: { clientMutationId: null } };
  },
});

export const match = handler.match;
export const handle = handler.handle;
