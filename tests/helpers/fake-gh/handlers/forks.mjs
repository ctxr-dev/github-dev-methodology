import { jsonResponse, matchPath, notFound, restError } from "../routes.mjs";
import { handle as repositoryHandle } from "./repository.mjs";

export const operation = "forks";

const FORK_ROUTE = "/repos/:owner/:repo/forks";
const REPO_ROUTE = "/repos/:owner/:repo";
const PERMISSIONS = Object.freeze({ admin: true, maintain: true, push: true, triage: true, pull: true });

const isForkCall = (request) => request.method === "POST" && matchPath(FORK_ROUTE, request.path) !== null;
const isRepoRead = (request) => request.method === "GET" && matchPath(REPO_ROUTE, request.path) !== null;

export const match = (request) => request.kind === "rest" && (isForkCall(request) || isRepoRead(request));

const parentBody = (slug, record) => ({ id: record.id, name: record.name, full_name: slug, owner: { login: record.owner.login, id: record.owner.id } });

function create(request, world, context) {
  const { owner, repo } = matchPath(FORK_ROUTE, request.path);
  const parent = world.repos?.[`${owner}/${repo}`];
  if (parent === undefined) return notFound();
  if (world.contrib?.forkingDisabled === true) return restError(403, "Forking is disabled for this repository.");
  const login = world.viewer.login;
  const name = request.body?.name ?? parent.name;
  if (world.repos[`${login}/${name}`] !== undefined) return restError(422, "Validation Failed", [{ resource: "Repository", code: "custom", message: "name already exists on this account" }]);
  const record = {
    id: 1000 + context.nextId(), name, private: false, default_branch: parent.default_branch, archived: false, fork: true, has_issues: false,
    delete_branch_on_merge: false, owner: { login, id: world.viewer.id, type: "User" }, permissions: { ...PERMISSIONS },
    parent: `${owner}/${repo}`, readyAfterReads: world.contrib?.forkReadyAfterReads ?? 0,
  };
  world.repos[`${login}/${name}`] = record;
  const shown = repositoryHandle({ ...request, method: "GET", path: `/repos/${login}/${name}` }, world, context);
  return jsonResponse(202, { ...shown.body, parent: parentBody(record.parent, parent) });
}

function read(request, world, context) {
  const { owner, repo } = matchPath(REPO_ROUTE, request.path);
  const slug = `${owner}/${repo}`;
  const record = world.repos?.[slug];
  if (record === undefined || record.fork !== true) return repositoryHandle(request, world, context);
  if (record.readyAfterReads > 0) {
    record.readyAfterReads -= 1;
    return notFound();
  }
  const shown = repositoryHandle(request, world, context);
  return jsonResponse(200, { ...shown.body, parent: parentBody(record.parent, world.repos[record.parent]) });
}

export const handle = (request, world, context) => (isForkCall(request) ? create(request, world, context) : read(request, world, context));
