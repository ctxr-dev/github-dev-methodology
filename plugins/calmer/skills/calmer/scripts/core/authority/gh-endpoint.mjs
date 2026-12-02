const SERVER = /^https?:\/\/[^/?#]*/i;
const ENTERPRISE_REST = /^api\/v3\//;
const ENTERPRISE_GRAPHQL = "api/graphql";

function withoutTrailingSlashes(text) {
  let end = text.length;
  while (end > 0 && text[end - 1] === "/") end -= 1;
  return text.slice(0, end);
}

function routeOf(text) {
  const stop = text.search(/[?#]/);
  return withoutTrailingSlashes((stop < 0 ? text : text.slice(0, stop)).replace(/^\/+/, ""));
}

export function endpointOf(text) {
  if (!SERVER.test(text)) return routeOf(text);
  const route = routeOf(text.replace(SERVER, ""));
  return route === ENTERPRISE_GRAPHQL ? "graphql" : route.replace(ENTERPRISE_REST, "");
}
