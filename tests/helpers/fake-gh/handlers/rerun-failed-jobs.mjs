import { jsonResponse, matchPath, notFound } from "../routes.mjs";

export const operation = "rerun-failed-jobs";

const ROUTE = "/repos/:owner/:repo/actions/runs/:run/rerun-failed-jobs";

export const match = (request) => request.kind !== "graphql" && request.method === "POST" && matchPath(ROUTE, request.path) !== null;

export function handle(request, world) {
  const { owner, repo, run } = matchPath(ROUTE, request.path);
  const record = world.runs?.[`${owner}/${repo}#${run}`];
  if (record === undefined) return notFound();
  record.reruns = (record.reruns ?? 0) + 1;
  return jsonResponse(201, {});
}
