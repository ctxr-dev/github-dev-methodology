import { jsonResponse, matchPath, notFound } from "../routes.mjs";
import { nodeId } from "../seed.mjs";

export const operation = "stacks";

const ONE = "/repos/:owner/:repo/stacks/:number";
const LIST = "/repos/:owner/:repo/stacks";

const pullBody = (slug, pull, baseRef) => ({
  id: pull.number,
  node_id: nodeId("PullRequest", pull.number),
  title: pull.title,
  state: pull.state,
  merged_at: pull.mergedAt ?? null,
  draft: pull.draft,
  html_url: `https://github.com/${slug}/pull/${pull.number}`,
  user: { login: pull.author },
  number: pull.number,
  url: `https://api.github.com/repos/${slug}/pulls/${pull.number}`,
  head: { ref: pull.branch, sha: pull.sha },
  base: { ref: baseRef },
});

const bodyOf = (slug, stack) => ({
  id: stack.id,
  number: stack.number,
  node_id: nodeId("Stack", stack.id),
  url: `https://api.github.com/repos/${slug}/stacks/${stack.number}`,
  base: { ref: stack.base },
  open: stack.open,
  created_at: stack.createdAt,
  pull_requests: stack.pulls.map((pull, at) => pullBody(slug, pull, at === 0 ? stack.base : stack.pulls[at - 1].branch)),
});

export const match = (request) => request.kind !== "graphql" && request.method === "GET" && (matchPath(ONE, request.path) !== null || matchPath(LIST, request.path) !== null);

export function handle(request, world) {
  const one = matchPath(ONE, request.path);
  const { owner, repo } = one ?? matchPath(LIST, request.path);
  const slug = `${owner}/${repo}`;
  if (world.repos?.[slug] === undefined) return notFound();
  const stacks = world.stacks?.[slug] ?? [];
  if (one === null) return jsonResponse(200, [...stacks].sort((left, right) => left.number - right.number).map((stack) => bodyOf(slug, stack)));
  const found = stacks.find((stack) => stack.number === Number(one.number));
  return found === undefined ? notFound() : jsonResponse(200, bodyOf(slug, found));
}
