import { ownRemote } from "./push-remote.mjs";
import { pushTargets } from "./push-targets.mjs";

const PULL_URL = /^https?:\/\/[^/]+\/([^/]+\/[^/]+)\/pull\/(\d+)/;
const REST_PULL = /^repos\/([^/]+\/[^/]+)\/(?:pulls|issues)\/(\d+)/;
const dirsOf = (command) => (command.tool === "git" ? command.global.dirs.map((word) => word.value) : []);

export function targetOf(hit) {
  const { command, segment, api } = hit;
  const leading = segment.vars.find((variable) => variable.name === "GH_REPO")?.value ?? null;
  const repo = command.repo ?? leading;
  const rest = api?.endpoint === undefined || api === null ? null : REST_PULL.exec(api.endpoint);
  if (rest !== null) return { repo: rest[1], number: Number(rest[2]), selector: null };
  const operands = (command.tool === "calmer" ? command.operands.slice(1) : command.operands).map((word) => word.value);
  const url = operands.map((text) => PULL_URL.exec(text)).find((found) => found !== null);
  if (url !== undefined) return { repo: url[1], number: Number(url[2]), selector: null };
  const number = operands.find((text) => /^\d+$/.test(text));
  return { repo, number: number === undefined ? null : Number(number), selector: number === undefined ? operands[0] ?? null : null };
}

export const SCOPE_WAIT_MS = 30_000;

function attempt(read, limit = null) {
  return new Promise((resolve) => {
    const timer = limit === null ? null : setTimeout(() => resolve(null), limit);
    Promise.resolve().then(read).then((value) => resolve(value ?? null), () => resolve(null)).finally(() => clearTimeout(timer));
  });
}

export async function gitFactsOf(command, context) {
  if (typeof context.gitFacts !== "function") return null;
  return attempt(() => context.gitFacts(dirsOf(command)));
}

export async function pullFactsOf(hit, context) {
  if (typeof context.scopeFacts !== "function") return null;
  const maxWaitMs = Math.min(context.maxWaitMs ?? SCOPE_WAIT_MS, SCOPE_WAIT_MS);
  return attempt(() => context.scopeFacts({ ...targetOf(hit), maxWaitMs }), maxWaitMs);
}

const REMOTE_BRANCH = /^refs\/heads\//;
const HEAD_ALIAS = /^@(?=:|$)/;
const PATTERN = /[*?[]/;
const SHORT_BRANCH_FORM = /^heads\//;

function refspecOf(text, facts) {
  const spec = text.replace(/^\+/, "").replace(HEAD_ALIAS, "HEAD");
  const target = spec.includes(":") ? spec.slice(spec.indexOf(":") + 1) : spec;
  if (target === "HEAD") return facts.detached === true || facts.branch == null ? null : facts.branch;
  if (PATTERN.test(target)) return null;
  if (SHORT_BRANCH_FORM.test(target)) return null;
  if (target.startsWith("refs/") && !REMOTE_BRANCH.test(target)) return null;
  return target.replace(REMOTE_BRANCH, "") === "" ? null : target.replace(REMOTE_BRANCH, "");
}

const DELETE_SPEC = /^\+?:/;
const DELETE_OPTIONS = new Set(["delete", "d", "D"]);

function deletesBranches(command, specs) {
  return command.options.some((option) => [...option.names, option.base].some((name) => DELETE_OPTIONS.has(name))) || specs.some((text) => DELETE_SPEC.test(text));
}

export function pushDestination(command, facts) {
  const none = { resolved: false, isDefault: false, names: [], deletes: false };
  if (facts === null || typeof facts.defaultBranch !== "string") return none;
  const { operands, readable } = pushTargets(command);
  if (!readable || operands.length < 2) return none;
  const specs = operands.slice(1);
  const names = specs.map((text) => refspecOf(text, facts));
  if (names.some((name) => name === null)) return none;
  return { resolved: true, isDefault: names.some((name) => name === facts.defaultBranch), names, deletes: deletesBranches(command, specs), get remoteIsOwn() { return ownRemote(operands[0], facts); } };
}

export async function pushesToDefault(hit, context) {
  const destination = pushDestination(hit.command, await gitFactsOf(hit.command, context));
  return destination.resolved && destination.isDefault;
}
