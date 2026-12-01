const QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      stackEntry { position }
      stack {
        number size baseRefName
        entries(first: 100) { pageInfo { hasNextPage } nodes { position pullRequest { number title state isDraft headRefName } } }
      }
    }
  }
}`;

export function createStackRead({ graphql, mapEnum }) {
  return async function stack(target) {
    const data = await graphql(QUERY, { owner: target.owner, name: target.repo, number: target.number });
    const pull = data?.repository?.pullRequest;
    if (!pull) throw new Error(`calmer: ${target.id} was not found`);
    if (!pull.stack) return Object.freeze({ stack: null, entry: null });
    const entries = pull.stack.entries.nodes.map((node) => Object.freeze({
      position: node.position,
      number: node.pullRequest?.number ?? null,
      title: node.pullRequest?.title ?? "",
      state: node.pullRequest ? mapEnum("PullRequestState", node.pullRequest.state) : "unknown",
      draft: node.pullRequest?.isDraft === true,
      branch: node.pullRequest?.headRefName ?? null,
    }));
    return Object.freeze({
      stack: Object.freeze({ number: pull.stack.number, size: pull.stack.size, base: pull.stack.baseRefName, entries, complete: pull.stack.entries.pageInfo.hasNextPage !== true }),
      entry: pull.stackEntry ? Object.freeze({ position: pull.stackEntry.position }) : null,
    });
  };
}

export function stackLines(read, number) {
  if (read.stack === null) return [`#${number} is not part of a stack`];
  const { stack, entry } = read;
  const where = entry === null ? `#${number} belongs to stack ${stack.number}` : `#${number} is entry ${entry.position} of ${stack.size} in stack ${stack.number}`;
  const rows = stack.entries.map((row) => `  ${row.position}. ${row.number === null ? "(a pull request you cannot read)" : `#${row.number}`} ${row.state}${row.draft ? ", draft" : ""}: ${row.title}${row.number === number ? "  <- this one" : ""}`);
  return [`${where}, on ${stack.base}`, ...rows, ...(stack.complete ? [] : ["  (more entries exist than this read shows)"])];
}
