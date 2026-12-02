const SERVER = /^https?:\/\/[^/?#]*/i;
const ENTERPRISE_REST = /^api\/v3\//;
const ENTERPRISE_GRAPHQL = "api/graphql";
const ESCAPE = /%([0-9a-f]{2})/gi;
const UNRESERVED = /^[A-Za-z0-9._~-]$/;

function unescaped(segment) {
  return segment.replace(ESCAPE, (escape, hex) => {
    const character = String.fromCharCode(Number.parseInt(hex, 16));
    return UNRESERVED.test(character) ? character : escape;
  });
}

function routeOf(text) {
  const stop = text.search(/[?#]/);
  const segments = [];
  for (const written of (stop < 0 ? text : text.slice(0, stop)).split("/")) {
    const segment = unescaped(written);
    if (segment === "..") segments.pop();
    else if (segment !== "" && segment !== ".") segments.push(segment);
  }
  return segments.join("/");
}

export function endpointOf(text) {
  if (!SERVER.test(text)) return routeOf(text);
  const route = routeOf(text.replace(SERVER, ""));
  return route === ENTERPRISE_GRAPHQL ? "graphql" : route.replace(ENTERPRISE_REST, "");
}
