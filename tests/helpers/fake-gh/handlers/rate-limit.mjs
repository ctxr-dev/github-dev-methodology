import { jsonResponse } from "../routes.mjs";
import { rateOf } from "../world.mjs";

export const operation = "rate-limit";

export const match = (request) => request.kind === "rest" && request.method === "GET" && request.path === "/rate_limit";

const view = ({ limit, remaining, reset }) => ({ limit, used: limit - remaining, remaining, reset });

export function handle(request, world) {
  const resources = Object.fromEntries(["core", "graphql", "search"].map((name) => [name, view(rateOf(world, name))]));
  return { ...jsonResponse(200, { resources, rate: resources.core }), free: true };
}
