import { jsonResponse, matchPath, notFound, restError } from "../routes.mjs";
import { viewerPermission } from "./repo-policy.mjs";

export const operation = "pulls-cross";

const LIST_ROUTE = "/repos/:owner/:repo/pulls";
const ONE_ROUTE = "/repos/:owner/:repo/pulls/:number";
const HEAD_FORM = /^([^:\s]+):(\S+)$/;
const HIDDEN_TOKEN = "Resource not accessible by personal access token";

export const match = (request) => request.kind === "rest" && ((["GET", "POST"].includes(request.method) && matchPath(LIST_ROUTE, request.path) !== null) || (request.method === "GET" && matchPath(ONE_ROUTE, request.path) !== null));

export function nextNumber(world, slug) {
  const numbers = ((world.contrib ??= {}).numbers ??= {});
  numbers[slug] = (numbers[slug] ?? 0) + 1;
  return numbers[slug];
}

export const pullsOf = (world, slug) => (((world.contrib ??= {}).pulls ??= {})[slug] ??= []);

const invalid = (field, code) => restError(422, "Validation Failed", [{ resource: "PullRequest", field, code }]);

function shown(pull) {
  const { headLabel, headRef, headLogin, baseRef, baseSlug, creator, ...rest } = pull;
  return {
    ...rest, user: { login: creator }, merged: pull.merged === true,
    head: { label: headLabel, ref: headRef, user: { login: headLogin }, repo: { full_name: `${headLogin}/${baseSlug.split("/")[1]}` } },
    base: { ref: baseRef, repo: { full_name: baseSlug } },
  };
}

function refusal(world, base, slug) {
  const owns = world.viewer.login === base.owner.login;
  if (!owns && world.contrib?.tokenKind === "fine") return restError(403, HIDDEN_TOKEN);
  const policy = base.policy ?? {};
  const canWrite = viewerPermission(base.permissions) !== "READ";
  if (!canWrite && policy.pullRequestCreationPolicy === "COLLABORATORS_ONLY") return restError(403, "Pull request creation on this repository is limited to collaborators.");
  if (!canWrite && policy.hasPullRequestsEnabled === false) return restError(403, "Pull requests are disabled for this repository.");
  return null;
}

function create(request, world, context) {
  const { owner, repo } = matchPath(LIST_ROUTE, request.path);
  const slug = `${owner}/${repo}`;
  const base = world.repos?.[slug];
  if (base === undefined) return notFound();
  const blocked = refusal(world, base, slug);
  if (blocked !== null) return blocked;
  const body = request.body ?? {};
  if (typeof body.title !== "string" || body.title.trim() === "") return invalid("title", "missing_field");
  const form = HEAD_FORM.exec(String(body.head ?? ""));
  const fork = form === null ? undefined : world.repos[`${form[1]}/${repo}`];
  if (form === null || fork === undefined || fork.parent !== slug) return invalid("head", "invalid");
  const number = nextNumber(world, slug);
  const pull = {
    number, id: 5000 + context.nextId(), html_url: `https://github.com/${slug}/pull/${number}`, title: body.title, body: body.body ?? "", state: "open",
    draft: body.draft === true, maintainer_can_modify: body.maintainer_can_modify === true, created_at: context.now(), labels: [],
    headLabel: body.head, headRef: form[2], headLogin: form[1], baseRef: body.base ?? base.default_branch, baseSlug: slug, creator: world.viewer.login,
  };
  pullsOf(world, slug).push(pull);
  return jsonResponse(201, shown(pull));
}

function list(request, world) {
  const { owner, repo } = matchPath(LIST_ROUTE, request.path);
  const slug = `${owner}/${repo}`;
  if (world.repos?.[slug] === undefined) return notFound();
  const { head, state = "open" } = request.query;
  const wanted = pullsOf(world, slug).filter((pull) => (head === undefined || pull.headLabel === head) && (state === "all" || pull.state === state));
  return jsonResponse(200, wanted.map(shown));
}

function one(request, world) {
  const { owner, repo, number } = matchPath(ONE_ROUTE, request.path);
  const found = pullsOf(world, `${owner}/${repo}`).find((pull) => pull.number === Number(number));
  return found === undefined ? notFound() : jsonResponse(200, shown(found));
}

export function handle(request, world, context) {
  if (request.method === "POST") return create(request, world, context);
  return matchPath(ONE_ROUTE, request.path) === null ? list(request, world) : one(request, world);
}
