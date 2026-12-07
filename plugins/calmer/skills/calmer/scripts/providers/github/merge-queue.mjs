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
  viewer { login }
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
    const viewer = data?.viewer?.login;
    const nodes = (data?.repository?.pullRequests?.nodes ?? []).filter((node) => node.isCrossRepository !== true || (typeof viewer === "string" && node.author?.login === viewer));
    const found = nodes.map((node) => ({ head: node.headRefOid, pull: describe(node, branch) }));
    const chosen = found.find(({ pull }) => pull.state === "open" || pull.state === "enqueued") ?? found.find(({ head }) => head === query.tip) ?? found[0];
    return chosen?.pull ?? null;
  };
}

const OWN_PULLS = `query OpenPullsOfMine($owner: String!, $name: String!, $after: String) {
  viewer { login }
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, first: 100, after: $after, orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes { number title headRefName isCrossRepository author { login } }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

const OWN_PULLS_PAGE_LIMIT = 10;

export function createOwnPulls({ graphql, identity }) {
  const where = `${identity.owner}/${identity.repo}`;
  return async function openPullsOfMine() {
    const mine = [];
    let after = null;
    for (let read = 0; read < OWN_PULLS_PAGE_LIMIT; read += 1) {
      const data = await graphql(OWN_PULLS, { owner: identity.owner, name: identity.repo, after });
      const login = data?.viewer?.login;
      if (typeof login !== "string" || login === "") throw new Error("calmer: github did not say who the viewer is");
      const pulls = data?.repository?.pullRequests;
      if (!pulls) throw new Error(`calmer: ${where} was not found`);
      for (const node of pulls.nodes) {
        if (node.author?.login === login && node.isCrossRepository !== true) mine.push(Object.freeze({ branch: node.headRefName, number: node.number, title: node.title }));
      }
      if (pulls.pageInfo.hasNextPage !== true) return Object.freeze(mine);
      after = pulls.pageInfo.endCursor;
    }
    throw new Error(`calmer: ${where} has more open pull requests than one read can hold`);
  };
}
