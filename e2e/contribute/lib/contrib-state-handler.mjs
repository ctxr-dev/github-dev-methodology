import { jsonResponse } from "../../../tests/helpers/fake-gh/routes.mjs";
import { handle as snapshotOf } from "../../scenarios/lib/handlers/e2e-pulls.mjs";

export const operation = "contrib-state";

const isState = (request) => request.kind === "graphql" && request.graphql.operation === null && request.graphql.query.includes("isMergeQueueEnabled");
const isSnapshot = (request) => request.kind === "graphql" && request.graphql.operation === "Snapshot";

export const match = (request) => isState(request) || isSnapshot(request);

const stateOf = (pull) => {
  if (pull.merged === true) return "MERGED";
  return pull.state === "closed" ? "CLOSED" : "OPEN";
};

function pullOf(request, world) {
  const { owner, name, number } = request.graphql.variables;
  return (world.contrib?.pulls?.[`${owner}/${name}`] ?? []).find((entry) => entry.number === Number(number));
}

function stateResponse(request, world) {
  const pull = pullOf(request, world);
  const pullRequest = pull === undefined ? null : { state: stateOf(pull), isInMergeQueue: false, isMergeQueueEnabled: false, mergeQueueEntry: null };
  return jsonResponse(200, { data: { repository: { pullRequest } } });
}

function snapshotResponse(request, world, context) {
  const response = snapshotOf(request, world, context);
  const pull = pullOf(request, world);
  const shown = response.body?.data?.repository?.pullRequest;
  if (pull === undefined || shown === null || shown === undefined) return response;
  const state = stateOf(pull);
  Object.assign(shown, { state, closed: state !== "OPEN", merged: state === "MERGED" });
  return response;
}

export const handle = (request, world, context) => (isState(request) ? stateResponse(request, world) : snapshotResponse(request, world, context));
