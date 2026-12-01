const PERSON = "author { __typename login } authorAssociation body";
const TEXT_QUERY = `query($owner: String!, $name: String!, $number: Int!, $threads: Boolean!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      comments(first: 100) { pageInfo { hasNextPage } nodes { ${PERSON} } }
      reviews(first: 100) { pageInfo { hasNextPage } nodes { ${PERSON} } }
      reviewThreads(first: 100) @include(if: $threads) { pageInfo { hasNextPage } nodes { id path line comments(first: 50) { pageInfo { hasNextPage } nodes { ${PERSON} } } } }
    }
  }
}`;
const FAILED_QUERY = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      commits(last: 1) { nodes { commit { statusCheckRollup { contexts(first: 100) { pageInfo { hasNextPage } nodes {
        __typename
        ... on CheckRun { name conclusion title summary text annotations(first: 20) { nodes { path message } } }
      } } } } } }
    }
  }
}`;

export const MAX_TEXT = 4000;
export const MAX_PERMISSION_READS = 30;
const PASSING = new Set(["success", "neutral", "skipped"]);
const PERMISSION_READ = new Set(["member", "collaborator"]);

const clip = (value) => {
  const text = String(value ?? "");
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)} [cut]` : text;
};
const group = (source, comments, cut = false) => Object.freeze({ source: cut ? `${source} (the first ones only)` : source, comments: Object.freeze(comments) });

export function createReadText({ graphql, rest, mapEnum, botLogin, writePermissions }) {
  return async function readText(target, { threads = false, log = false } = {}) {
    const permissions = new Map();
    const writes = async (login, association) => {
      if (association === "owner") return true;
      if (!PERMISSION_READ.has(association) || permissions.size >= MAX_PERMISSION_READS && !permissions.has(login)) return false;
      if (!permissions.has(login)) {
        try {
          const found = await rest(`repos/${target.owner}/${target.repo}/collaborators/${encodeURIComponent(login)}/permission`);
          permissions.set(login, writePermissions.includes(found?.permission));
        } catch {
          permissions.set(login, false);
        }
      }
      return permissions.get(login);
    };
    const personOf = async (node) => {
      const association = mapEnum("CommentAuthorAssociation", node.authorAssociation);
      const who = node.author === null ? "ghost" : node.author.__typename === "Bot" ? botLogin(node.author.login) : node.author.login;
      return { who, association, writeAccess: node.author === null ? false : await writes(node.author.login, association), text: clip(node.body) };
    };
    const commentsOf = async (nodes) => {
      const found = [];
      for (const node of nodes) found.push(await personOf(node));
      return found;
    };
    const variables = { owner: target.owner, name: target.repo, number: target.number };
    const read = (await graphql(TEXT_QUERY, { ...variables, threads }))?.repository?.pullRequest;
    if (!read) throw new Error(`calmer: ${target.id} was not found`);
    const groups = [
      group(`pull request comments on ${target.id}`, await commentsOf(read.comments.nodes), read.comments.pageInfo.hasNextPage),
      group(`review summaries on ${target.id}`, await commentsOf(read.reviews.nodes.filter((node) => String(node.body ?? "").trim() !== "")), read.reviews.pageInfo.hasNextPage),
    ];
    if (threads) {
      const listed = read.reviewThreads.nodes.map(async (thread) => group(`review thread ${thread.id} on ${thread.path}${thread.line === null || thread.line === undefined ? "" : `:${thread.line}`}`, await commentsOf(thread.comments.nodes), thread.comments.pageInfo.hasNextPage));
      groups.push(...(await Promise.all(listed)));
      if (read.reviewThreads.nodes.length === 0) groups.push(group(`review threads on ${target.id}`, []));
      if (read.reviewThreads.pageInfo.hasNextPage) groups.push(group(`more review threads exist on ${target.id} than one read holds`, []));
    }
    if (log) groups.push(...(await failedOutput(graphql, variables, target, mapEnum)));
    return Object.freeze(groups);
  };
}

async function failedOutput(graphql, variables, target, mapEnum) {
  const data = await graphql(FAILED_QUERY, variables);
  const rollup = data?.repository?.pullRequest?.commits?.nodes?.[0]?.commit?.statusCheckRollup ?? null;
  const failed = (rollup?.contexts.nodes ?? []).filter((node) => node.__typename === "CheckRun" && node.conclusion !== null && !PASSING.has(mapEnum("CheckConclusionState", node.conclusion)));
  const found = failed.map((node) => {
    const parts = [node.title, node.summary, node.text, ...(node.annotations?.nodes ?? []).map((note) => `${note.path}: ${note.message}`)].filter((part) => typeof part === "string" && part.trim() !== "");
    return group(`output of the failing check ${node.name} on ${target.id}, not the full job log`, [{ who: `check ${node.name}`, association: "none", writeAccess: false, text: clip(parts.join("\n")) }]);
  });
  if (rollup?.contexts.pageInfo.hasNextPage) found.push(group(`more checks exist on ${target.id} than one read holds`, []));
  return found.length > 0 ? found : [group(`failing checks on ${target.id}`, [])];
}
