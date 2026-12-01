export const DOCS_URL = "https://docs.github.com/rest";

export function matchPath(pattern, path) {
  const want = pattern.split("/");
  const have = path.split("/");
  if (want.length !== have.length) return null;
  const params = {};
  for (let index = 0; index < want.length; index += 1) {
    if (want[index].startsWith(":")) {
      if (have[index] === "") return null;
      params[want[index].slice(1)] = decodeURIComponent(have[index]);
    } else if (want[index] !== have[index]) return null;
  }
  return params;
}

export const jsonResponse = (status, body, headers = {}) => ({ status, body, headers });

export const restError = (status, message, errors) => jsonResponse(status, { message, ...(errors === undefined ? {} : { errors }), documentation_url: DOCS_URL });

export const notFound = () => jsonResponse(404, { message: "Not Found", documentation_url: DOCS_URL, status: "404" });

export const graphqlOk = (data) => jsonResponse(200, { data });

export const graphqlErrors = (errors, data) => jsonResponse(200, data === undefined ? { errors } : { data, errors });
