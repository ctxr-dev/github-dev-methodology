import { jsonResponse, matchPath, notFound, restError } from "../routes.mjs";
import { nextNumber, pullsOf } from "./pulls-cross.mjs";

export const operation = "search";

const SEARCH_ROUTE = "/search/issues";
const LIST_ROUTE = "/repos/:owner/:repo/issues";
const ONE_ROUTE = "/repos/:owner/:repo/issues/:number";

const listsByCreator = (request) => request.query.creator !== undefined && matchPath(LIST_ROUTE, request.path) !== null;

export const match = (request) => request.kind === "rest"
  && ((request.method === "GET" && (request.path === SEARCH_ROUTE || listsByCreator(request) || matchPath(ONE_ROUTE, request.path) !== null))
    || (request.method === "POST" && matchPath(LIST_ROUTE, request.path) !== null));

export const issuesOf = (world, slug) => (((world.contrib ??= {}).issues ??= {})[slug] ??= []);

const shownIssue = (issue) => ({ ...issue, user: { login: issue.creator }, labels: [], assignees: [] });
const shownPull = (pull) => ({ number: pull.number, title: pull.title, body: pull.body, state: pull.state, html_url: pull.html_url, created_at: pull.created_at, closed_at: pull.closed_at ?? null, user: { login: pull.creator }, pull_request: { url: pull.html_url } });
const everything = (world, slug) => [...issuesOf(world, slug).map(shownIssue), ...pullsOf(world, slug).map(shownPull)].sort((a, b) => a.number - b.number);

function parseQuery(text) {
  const out = { slug: null, kind: null, states: [], terms: [] };
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    if (word.startsWith("repo:")) out.slug = word.slice(5);
    else if (word === "is:issue" || word === "is:pr") out.kind = word.slice(3);
    else if (word.startsWith("state:")) out.states.push(word.slice(6));
    else out.terms.push(word.replace(/^"|"$/g, "").toLowerCase());
  }
  return out;
}

function searchIssues(request, world) {
  const query = parseQuery(request.query.q ?? "");
  if (query.slug === null || world.repos?.[query.slug] === undefined) return restError(422, "Validation Failed", [{ resource: "Search", field: "q", code: "invalid" }]);
  const items = everything(world, query.slug).filter((item) => {
    const isPull = item.pull_request !== undefined;
    const text = `${item.title}\n${item.body ?? ""}`.toLowerCase();
    return (query.kind === null || (query.kind === "pr") === isPull) && query.terms.every((term) => text.includes(term)) && (query.states.length === 0 || query.states.includes(item.state));
  });
  return jsonResponse(200, { total_count: items.length, incomplete_results: false, items });
}

function createIssue(request, world, context) {
  const { owner, repo } = matchPath(LIST_ROUTE, request.path);
  const slug = `${owner}/${repo}`;
  const base = world.repos?.[slug];
  if (base === undefined) return notFound();
  if (!base.has_issues || base.policy?.viewerCanCreateIssues === false) return restError(410, "Issues are disabled for this repo");
  const body = request.body ?? {};
  if (typeof body.title !== "string" || body.title.trim() === "") return restError(422, "Validation Failed", [{ resource: "Issue", field: "title", code: "missing_field" }]);
  const number = nextNumber(world, slug);
  const issue = { number, id: 9000 + context.nextId(), html_url: `https://github.com/${slug}/issues/${number}`, title: body.title, body: body.body ?? "", state: "open", created_at: context.now(), creator: world.viewer.login };
  issuesOf(world, slug).push(issue);
  return jsonResponse(201, shownIssue(issue));
}

function listIssues(request, world) {
  const { owner, repo } = matchPath(LIST_ROUTE, request.path);
  const slug = `${owner}/${repo}`;
  if (world.repos?.[slug] === undefined) return notFound();
  const { creator, since, state = "open" } = request.query;
  const wanted = everything(world, slug).filter((item) => (creator === undefined || item.user.login === creator) && (since === undefined || item.created_at >= since) && (state === "all" || item.state === state));
  return jsonResponse(200, wanted);
}

function oneIssue(request, world) {
  const { owner, repo, number } = matchPath(ONE_ROUTE, request.path);
  const slug = `${owner}/${repo}`;
  const found = world.repos?.[slug] === undefined ? undefined : everything(world, slug).find((item) => item.number === Number(number));
  return found === undefined ? notFound() : jsonResponse(200, found);
}

export function handle(request, world, context) {
  if (request.path === SEARCH_ROUTE) return searchIssues(request, world);
  if (request.method === "POST") return createIssue(request, world, context);
  return matchPath(ONE_ROUTE, request.path) === null ? listIssues(request, world) : oneIssue(request, world);
}
