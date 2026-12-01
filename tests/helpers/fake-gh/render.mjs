const STATUS_TEXT = Object.freeze({
  200: "OK", 201: "Created", 202: "Accepted", 204: "No Content", 205: "Reset Content", 206: "Partial Content",
  301: "Moved Permanently", 302: "Found", 303: "See Other", 304: "Not Modified", 307: "Temporary Redirect", 308: "Permanent Redirect",
  400: "Bad Request", 401: "Unauthorized", 402: "Payment Required", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed",
  406: "Not Acceptable", 409: "Conflict", 410: "Gone", 411: "Length Required", 412: "Precondition Failed", 413: "Request Entity Too Large",
  415: "Unsupported Media Type", 418: "I'm a Teapot", 422: "Unprocessable Entity", 423: "Locked", 424: "Failed Dependency",
  428: "Precondition Required", 429: "Too Many Requests", 451: "Unavailable For Legal Reasons",
  500: "Internal Server Error", 501: "Not Implemented", 502: "Bad Gateway", 503: "Service Unavailable", 504: "Gateway Timeout",
});
const JSON_TYPE = /[/+]json(;|$)/;

export const statusText = (status) => STATUS_TEXT[status] ?? "";

export function canonicalHeader(name) {
  return String(name).toLowerCase().split("-").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join("-");
}

function headerBlock(headers) {
  return Object.entries(headers)
    .map(([name, value]) => [canonicalHeader(name), Array.isArray(value) ? value.join(", ") : String(value)])
    .filter(([name]) => name !== "Status")
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, value]) => `${name}: ${value}\r\n`)
    .join("");
}

function messagesOf(errors) {
  return errors.flatMap((entry) => {
    if (typeof entry === "string") return [entry];
    if (entry !== null && typeof entry === "object" && !Array.isArray(entry)) return [typeof entry.message === "string" ? entry.message : ""];
    return [];
  });
}

function serverErrorOf(bodyText, status) {
  let parsed;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return "";
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return "";
  const { message, errors } = parsed;
  if (typeof errors === "string" && errors !== "") return typeof message === "string" && message !== "" ? `${errors} (${message})` : errors;
  if (typeof message === "string" && message !== "") return `${message} (HTTP ${status})`;
  return Array.isArray(errors) ? messagesOf(errors).join("\n") : "";
}

export function render(response, { include, silent, graphql }) {
  const { status, proto = "HTTP/2.0", headers = {}, bodyText = "" } = response;
  let stdout = include ? `${proto} ${status} ${statusText(status)}\n${headerBlock(headers)}\r\n` : "";
  if (status === 204) return { stdout, stderr: "", exit: 0 };
  const contentType = Object.entries(headers).find(([name]) => name.toLowerCase() === "content-type")?.[1] ?? "";
  let serverError = JSON_TYPE.test(contentType) && (graphql || status >= 400) ? serverErrorOf(bodyText, status) : "";
  if (!silent) stdout += bodyText;
  if (serverError === "" && status > 299) serverError = `HTTP ${status}`;
  return serverError === "" ? { stdout, stderr: "", exit: 0 } : { stdout, stderr: `gh: ${serverError}\n`, exit: 1 };
}
