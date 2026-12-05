const OWN_PULLS = `query OpenPullsOfMine($owner: String!, $name: String!, $after: String) {
  viewer { login }
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, first: 100, after: $after, orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes { number title headRefName isCrossRepository author { login } }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

const PAGE_LIMIT = 10;

export function createOwnPulls({ graphql, identity }) {
  const where = `${identity.owner}/${identity.repo}`;
  return async function openPullsOfMine() {
    const mine = [];
    let after = null;
    for (let read = 0; read < PAGE_LIMIT; read += 1) {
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
