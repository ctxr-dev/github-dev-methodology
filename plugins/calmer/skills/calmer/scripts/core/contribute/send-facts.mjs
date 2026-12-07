import { evidenceBundle } from "./evidence.mjs";
import { UPSTREAM, readBundle } from "./record.mjs";

const FIELD = "\x1f";
const ENTRY = "\x1e";
const LOG_FORMAT = `--format=%H${FIELD}%s${FIELD}%B${ENTRY}`;
const PLAIN_DIFF = ["--no-color", "--no-ext-diff", "--no-textconv", "--no-renames"];
const FETCH_TIMEOUT_MS = 120_000;

function read(git, cwd, args, what) {
  const done = git.run(cwd, args);
  if (done.status !== 0) throw new Error(`calmer: git could not ${what}: ${String(done.stderr).trim().split("\n")[0]}`);
  return done.stdout;
}

export function gitFacts({ git, cwd, base, head }) {
  const range = `${base}...${head}`;
  const log = read(git, cwd, ["log", "--reverse", LOG_FORMAT, `${base}..${head}`], "read the commits");
  const commits = log.split(ENTRY).map((entry) => entry.replace(/^\n/, "")).filter((entry) => entry !== "").map((entry) => {
    const [sha, subject, message] = entry.split(FIELD);
    return { sha, subject, message: message.trimEnd() };
  });
  const names = read(git, cwd, ["diff", ...PLAIN_DIFF, "--name-only", "-z", range], "list the changed files");
  return {
    commits,
    diffStat: read(git, cwd, ["diff", ...PLAIN_DIFF, "--stat", range], "count the changes").trimEnd(),
    diff: read(git, cwd, ["diff", ...PLAIN_DIFF, range], "read the diff"),
    paths: names.split("\0").filter((path) => path !== ""),
  };
}

export function fetchBase({ git, clone, base }) {
  git.run(clone, ["fetch", "--quiet", "origin"], { timeout: FETCH_TIMEOUT_MS, env: { GIT_TERMINAL_PROMPT: "0" } });
  return base !== null && git.ok(clone, ["cat-file", "-e", `${base}^{commit}`]);
}

export function bundleOf({ deps, key, text }) {
  const stored = key === null ? null : readBundle({ home: deps.home, id: key });
  if (stored !== null) return stored;
  const failing = text.command !== undefined || text.output !== undefined ? { command: text.command ?? null, output: text.output ?? "" } : null;
  return evidenceBundle({ deps, source: { drift: null, failing } });
}

export const checksArgument = ({ deps, viewer, worktree }) => ({
  home: deps.home, exec: deps.exec, env: deps.env, who: deps.who, client: deps.client ?? null, sessionRoot: deps.kit.repository?.root ?? null, upstream: UPSTREAM, worktree, noreply: viewer.noreply, masker: deps.masker,
});

export const previewKit = (deps) => ({ home: deps.home, atomic: deps.atomic, masker: deps.masker, now: deps.now, holder: deps.kit.holder });
