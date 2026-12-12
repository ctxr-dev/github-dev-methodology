import { RequestFailed } from "../../core/request/errors.mjs";
import { GITHUB_HOST, ghEnvironment } from "./transport.mjs";

export const LOGIN_TIMEOUT_MS = 60_000;

const GATE = /\bHTTP 429\b|rate limit|too many requests|abuse/i;
const HTTP_STATUS = /\bHTTP (\d{3})\b/;
const GATE_STATUS = 429;
const AUTH_STATUS = 401;

const hostArgsOf = (host) => (host === GITHUB_HOST ? [] : ["--hostname", host]);

export function loginFailure(host, stderr) {
  const detail = String(stderr ?? "");
  if (GATE.test(detail)) {
    const status = Number(HTTP_STATUS.exec(detail)?.[1] ?? GATE_STATUS);
    return new RequestFailed(`calmer: GitHub is rate limiting requests on ${host}, so the gh login cannot be read yet (HTTP ${status}): wait a few minutes and run the command again`, { status, verdict: "secondary" });
  }
  return new RequestFailed(`calmer: cannot read the gh login on ${host}: run gh auth login`, { status: AUTH_STATUS, verdict: "client" });
}

export function readLogin(exec, host) {
  const result = exec.run("gh", ["api", ...hostArgsOf(host), "user", "--jq", ".login"], { timeout: LOGIN_TIMEOUT_MS, env: ghEnvironment(host) });
  const login = String(result.stdout ?? "").trim();
  if (result.status !== 0 || login === "") throw loginFailure(host, result.stderr);
  return login;
}
