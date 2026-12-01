const QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      state
      isInMergeQueue
      isMergeQueueEnabled
      mergeQueueEntry { state position estimatedTimeToMerge }
    }
  }
}`;

export const queuedLine = (entry) => `queued, position ${entry.position}`;

export function createQueueRead({ graphql, mapEnum }) {
  return async function queue(target) {
    const data = await graphql(QUERY, { owner: target.owner, name: target.repo, number: target.number });
    const pull = data?.repository?.pullRequest;
    if (!pull) throw new Error(`calmer: ${target.id} was not found`);
    const raw = pull.mergeQueueEntry ?? null;
    const state = mapEnum("PullRequestState", pull.state);
    const entry = raw === null ? null : Object.freeze({
      state: mapEnum("MergeQueueEntryState", raw.state),
      position: raw.position,
      estimatedSeconds: Number.isInteger(raw.estimatedTimeToMerge) ? raw.estimatedTimeToMerge : null,
    });
    return Object.freeze({ state: state === "open" && pull.isInMergeQueue === true ? "enqueued" : state, enabled: pull.isMergeQueueEnabled === true, entry });
  };
}
