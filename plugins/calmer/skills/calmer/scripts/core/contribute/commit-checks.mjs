import { accountOf, gitEnvOverlay } from "./private-strings.mjs";

const FIELDS = ["%H", "%an", "%ae", "%cn", "%ce", "%ad", "%cd", "%G?", "%P", "%(trailers:only,unfold)", "%B"];
const FORMAT = FIELDS.join("%x00");
const UTC_DATE = / \+0000$/;
const SIGNATURE_HEADER = /^gpgsig(?:-sha256)? /m;
const ANTHROPIC = "noreply@anthropic.com";
const TRAILER_LINE = /^([A-Za-z][A-Za-z0-9-]*):[ \t]*(.*)$/;
const ENDS_IN_ADDRESS = /<[^<>]+>\s*$/;
const SIGNED_OFF_LINE = /^[ \t]*signed-off-by[ \t]*:/im;
const SAFE_WORD = /^[A-Za-z0-9_./@:+=-]+$/;
const MECHANICAL = Object.freeze(["identity", "signing", "date"]);

const WHAT = Object.freeze({
  identity: "has an author or a committer other than your noreply address",
  signing: "carries a signature, which can show who you are",
  date: "has a date that is not in UTC, which shows the time zone of this machine",
  trailer: "has a trailer that is not allowed: only Assisted-by, and Co-authored-by with a noreply address",
  disclosure: "has no Assisted-by trailer",
});
const EDIT_BY_HAND = "Change its message with git commit --amend and add the missing trailer or remove the trailer that is not allowed.";
const NOT_LATEST = "That command changes the latest commit only, and this one is older: put your work in one commit first.";

const quoted = (path) => (SAFE_WORD.test(path) ? path : `'${path.replaceAll("'", "'\\''")}'`);
const asked = (value) => /^[^-\s]\S*$/.test(String(value));

export function amendCommand({ failures, worktree }) {
  if (!failures.some((failure) => MECHANICAL.includes(failure))) return null;
  const utc = failures.includes("date") || failures.includes("signing");
  const words = ["git", "-C", quoted(worktree), "commit", "--amend", "--reset-author"];
  if (utc) words.push("--no-edit");
  if (failures.includes("signing")) words.push("--no-gpg-sign");
  return `${utc ? "TZ=UTC " : ""}${words.join(" ")}`;
}

const AT_TOKEN = /[^\s<>,;]*@[^\s<>,;]*/g;
const MODEL_VERSION = /^[A-Za-z0-9._:-]+@\d{8}$/;
const BRACKETED = /<[^<>]*>/g;

const isAllowedAddress = (token, noreply) => [ANTHROPIC, noreply.toLowerCase()].includes(token.toLowerCase());
const atTokensAllowed = (value, noreply, versions) => (value.match(AT_TOKEN) ?? []).every((token) => isAllowedAddress(token, noreply) || (versions && MODEL_VERSION.test(token)));
const bracketsAllowed = (value, noreply) => (value.match(BRACKETED) ?? []).every((group) => isAllowedAddress(group.slice(1, -1), noreply));

function trailerProblem(line, noreply) {
  const found = TRAILER_LINE.exec(line);
  if (found === null) return true;
  const [, key, value] = found;
  if (key.toLowerCase() === "assisted-by") return value.trim() === "" || !atTokensAllowed(value, noreply, true);
  if (key.toLowerCase() !== "co-authored-by") return true;
  return !ENDS_IN_ADDRESS.test(value) || !atTokensAllowed(value, noreply, false) || !bracketsAllowed(value, noreply);
}

function failuresOf(commit, { noreply, requireAssistedBy }) {
  const failures = [];
  if (![commit.authorName, commit.authorEmail, commit.committerName, commit.committerEmail].every((value) => value === noreply)) failures.push("identity");
  if (commit.signature !== "N" || commit.signed === true) failures.push("signing");
  if (!UTC_DATE.test(commit.authorDate) || !UTC_DATE.test(commit.committerDate)) failures.push("date");
  const trailers = commit.trailers.split("\n").filter((line) => line.trim() !== "");
  if (trailers.some((line) => trailerProblem(line, noreply)) || SIGNED_OFF_LINE.test(commit.message)) failures.push("trailer");
  const merge = commit.parents.trim().split(/\s+/).filter(Boolean).length > 1;
  if (requireAssistedBy === true && !merge && !trailers.some((line) => /^assisted-by\s*:\s*[^\s:]+:\S+/i.test(line))) failures.push("disclosure");
  return failures;
}

const trailerFix = (tool) => `Add the trailer Assisted-by: ${tool}:<model> to its message, with your own model in place of <model>.`;

function linesOf({ sha, failures, fix }, at, tool) {
  if (failures.length === 0) return [];
  const own = failures.map((failure) => `Commit ${sha.slice(0, 7)} ${WHAT[failure]}.`);
  const older = fix !== null && at > 0 ? [NOT_LATEST] : [];
  const trailer = failures.includes("disclosure") ? [trailerFix(tool)] : [];
  const byHand = failures.some((failure) => !MECHANICAL.includes(failure)) ? [EDIT_BY_HAND] : [];
  return [...own, ...(fix === null ? [] : [`Fix it with: ${fix}`]), ...older, ...trailer, ...byHand];
}

export function judgeCommits({ commits, noreply, worktree, client = null, requireAssistedBy = true }) {
  if (typeof noreply !== "string" || noreply === "") throw new Error("calmer: the commit check needs the noreply identity");
  const judged = commits.map((commit) => {
    const failures = failuresOf(commit, { noreply, requireAssistedBy });
    return { sha: commit.sha, subject: commit.message.split("\n")[0], failures, fix: amendCommand({ failures, worktree }) };
  });
  if (judged.length === 0) return { ok: false, commits: judged, lines: ["There is no commit to send."] };
  const tool = client?.id ?? "<tool>";
  return { ok: judged.every((commit) => commit.failures.length === 0), commits: judged, lines: judged.flatMap((commit, at) => linesOf(commit, at, tool)) };
}

function gitRun({ exec, env, who, worktree }, args, failure) {
  const result = exec.run("git", ["-C", worktree, ...args], { env: gitEnvOverlay(env, (who ?? accountOf()).home) });
  if (result.error !== null || result.status !== 0) throw new Error(failure);
  return result.stdout;
}

const carriesSignature = (raw) => SIGNATURE_HEADER.test(raw.split("\n\n")[0]);

function readCommits(ports) {
  const { base, head } = ports;
  if (![base, head].every(asked)) throw new Error("calmer: the commit range must be two names that do not start with a dash");
  const tokens = gitRun(ports, ["log", "-z", "--date=raw", `--format=${FORMAT}`, "--end-of-options", `${base}..${head}`], "calmer: git could not list the commits to send").split("\0");
  if (tokens.at(-1) === "") tokens.pop();
  if (tokens.length % FIELDS.length !== 0) throw new Error("calmer: git gave commits in a shape that the check does not know");
  const commits = [];
  for (let at = 0; at < tokens.length; at += FIELDS.length) {
    const [sha, authorName, authorEmail, committerName, committerEmail, authorDate, committerDate, signature, parents, trailers, message] = tokens.slice(at, at + FIELDS.length);
    const signed = carriesSignature(gitRun(ports, ["cat-file", "commit", sha], "calmer: git could not read a commit to send"));
    commits.push({ sha, authorName, authorEmail, committerName, committerEmail, authorDate, committerDate, signature, signed, parents, trailers, message: message.replace(/\n+$/, "") });
  }
  return commits;
}

export function checkCommits({ exec, env, who, worktree, base, head, noreply, client = null, requireAssistedBy = true }) {
  return judgeCommits({ commits: readCommits({ exec, env, who, worktree, base, head }), noreply, worktree, client, requireAssistedBy });
}
