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

const BRANCH_PULLS = `query PullsOfBranch($owner: String!, $name: String!, $branch: String!) {
  repository(owner: $owner, name: $name) {
    pullRequests(headRefName: $branch, first: 20, orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes { number url title state headRefOid isInMergeQueue isCrossRepository mergeQueueEntry { position } author { login } }
    }
  }
}`;

export function createPullLookup({ graphql, mapEnum, identity }) {
  const describe = (node, branch) => {
    const state = mapEnum("PullRequestState", node.state);
    const enqueued = state === "open" && node.isInMergeQueue === true;
    return {
      state: enqueued ? "enqueued" : state,
      number: node.number, url: node.url, title: node.title, branch, author: node.author?.login ?? null,
      ...(enqueued ? { position: node.mergeQueueEntry?.position ?? 0 } : {}),
      ...(state === "merged" ? { mergedHeadSha: node.headRefOid } : {}),
    };
  };
  return async function pullFor(query) {
    const branch = query?.branch;
    if (typeof branch !== "string" || branch === "") return null;
    const data = await graphql(BRANCH_PULLS, { owner: identity.owner, name: identity.repo, branch });
    const nodes = (data?.repository?.pullRequests?.nodes ?? []).filter((node) => node.isCrossRepository !== true);
    const found = nodes.map((node) => ({ head: node.headRefOid, pull: describe(node, branch) }));
    const chosen = found.find(({ pull }) => pull.state === "open" || pull.state === "enqueued") ?? found.find(({ head }) => head === query.tip) ?? found[0];
    return chosen?.pull ?? null;
  };
}
