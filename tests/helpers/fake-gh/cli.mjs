import { GhUsageError, parseApiArgs } from "./args.mjs";
import { forbiddenReason } from "./forbidden.mjs";
import { appendEntry } from "./log.mjs";
import { render } from "./render.mjs";
import { buildRequest } from "./request.mjs";
import { loadHandlers, respond } from "./router.mjs";
import { withWorld } from "./world.mjs";

export const EXIT = Object.freeze({ ok: 0, failed: 1, authRequired: 4, harness: 99 });
const VERSION = "2.104.0";
const VERSION_DATE = "2026-11-12";
const TOKEN_VARIABLES = ["GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN"];
const API_LOGIN = "To get started with GitHub CLI, please run:  gh auth login\nAlternatively, populate the GH_TOKEN environment variable with a GitHub API authentication token.\n";
const STATUS_LOGIN = "You are not logged into any GitHub hosts. To log in, run: gh auth login\n";
const REDACTED_HEADERS = ["authorization", "cookie", "proxy-authorization"];

const done = (stdout, stderr, exit) => ({ stdout, stderr, exit });

const HEADER_FLAG = /^(?:-H|--header)(=?)(.*)$/;

function redactHeader(text) {
  const name = text.split(":")[0].trim().toLowerCase();
  return REDACTED_HEADERS.includes(name) ? `${text.split(":")[0]}: [redacted]` : text;
}

function redactArgv(argv) {
  return argv.map((arg, index) => {
    const attached = HEADER_FLAG.exec(arg);
    if (attached !== null && attached[2] !== "") return `${arg.slice(0, arg.length - attached[2].length)}${redactHeader(attached[2])}`;
    return argv[index - 1] === "-H" || argv[index - 1] === "--header" ? redactHeader(arg) : arg;
  });
}

const tokenIn = (env) => TOKEN_VARIABLES.some((name) => env[name] !== undefined && env[name] !== "");
const authenticated = (world, env) => (world.auth !== null && world.auth !== undefined) || tokenIn(env);

function versionOutcome(world) {
  return { result: done(`gh version ${world.version ?? VERSION} (${VERSION_DATE})\nhttps://github.com/cli/cli/releases/tag/v${world.version ?? VERSION}\n`, "", EXIT.ok), entry: { kind: "version" } };
}

function authStatusOutcome(world, env) {
  if (!authenticated(world, env)) return { result: done("", STATUS_LOGIN, EXIT.failed), entry: { kind: "auth-status" } };
  const via = tokenIn(env) ? "GH_TOKEN" : "fake";
  const login = world.auth?.login ?? world.viewer?.login ?? "fake-user";
  return { result: done(`${world.host}\n  ✓ Logged in to ${world.host} account ${login} (${via})\n  - Active account: true\n`, "", EXIT.ok), entry: { kind: "auth-status" } };
}

function unsupportedOutcome(argv) {
  const named = argv.filter((arg) => !arg.startsWith("-")).slice(0, 2).join(" ");
  return { result: done("", `fake gh: the command "${named}" is not implemented; the fake serves gh api, gh auth status and gh --version\n`, EXIT.failed), entry: { kind: "unsupported" } };
}

function requestEntry(request) {
  const headers = Object.fromEntries(Object.entries(request.headers).map(([name, value]) => [name, REDACTED_HEADERS.includes(name) ? "[redacted]" : value]));
  return {
    method: request.method, path: request.path, query: request.query, headers, body: request.body ?? request.bodyText,
    graphql: request.graphql === null ? null : { operation: request.graphql.operation, type: request.graphql.type, roots: request.graphql.roots, variables: request.graphql.variables },
  };
}

function apiOutcome({ argv, env, readFile, stdin, world, handlers }) {
  let parsed;
  let request;
  try {
    parsed = parseApiArgs(argv.slice(1));
    request = buildRequest(parsed, { env, readFile, stdin });
  } catch (error) {
    return { result: done("", `fake gh: ${error.message}\n`, EXIT.failed), entry: { kind: "usage" } };
  }
  const entry = { kind: "api", ...requestEntry(request) };
  if (!authenticated(world, env)) return { result: done("", API_LOGIN, EXIT.authRequired), entry: { ...entry, unauthenticated: true } };
  const forbidden = forbiddenReason(request);
  if (forbidden !== null) return { result: done("", `fake gh: forbidden call: ${forbidden}\n`, EXIT.harness), entry: { ...entry, forbidden } };
  const { response, handler, fault } = respond({ request, world, handlers });
  const rendered = render(response, { include: parsed.include, silent: parsed.silent, graphql: request.kind === "graphql" });
  return { result: done(rendered.stdout, rendered.stderr, rendered.exit), entry: { ...entry, handler, fault, status: response.status } };
}

function outcomeOf(input) {
  const [command, subcommand] = input.argv;
  if (command === "--version" || command === "version") return versionOutcome(input.world);
  if (command === "auth" && subcommand === "status") return authStatusOutcome(input.world, input.env);
  if (command === "api") return apiOutcome(input);
  return unsupportedOutcome(input.argv);
}

export async function runFakeGh({ argv, env, cwd, stdin = "", readFile, handlersDir }) {
  const worldPath = env.FAKE_GH_WORLD;
  const logPath = env.FAKE_GH_LOG;
  if (!worldPath || !logPath) return done("", "fake gh: FAKE_GH_WORLD and FAKE_GH_LOG must name the world and the log\n", EXIT.harness);
  const handlers = await loadHandlers(handlersDir);
  return withWorld(worldPath, (world) => {
    world.calls += 1;
    const { result, entry } = outcomeOf({ argv, env, readFile, stdin, world, handlers });
    appendEntry(logPath, { n: world.calls, at: world.clock.now, argv: redactArgv(argv), cwd, ...entry, exit: result.exit });
    return result;
  });
}
