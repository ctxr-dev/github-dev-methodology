const CALL_START = /\bsh\s*(?:\(|`)/g;
const ARGUMENT_END = /^\s*[,)]/;
const QUOTES = ["\"\"\"", "'''", "\"", "'", "`"];
const ESCAPES = Object.freeze({ n: "\n", t: "\t", r: "\r", "0": "\0" });
const GITHUB_READ_OPS = Object.freeze(["repo_view", "file_read", "search_issues", "search_prs", "search_code", "search_commits", "search_repos", "run_watch"]);
const UNREADABLE_GITHUB_CALL = "$(unreadable github call)";
const PULL_REQUEST_STATES = Object.freeze(["open", "closed"]);

const unescapeLiteral = (body) => body.replace(/\\([\s\S])/g, (_, char) => ESCAPES[char] ?? char);

function closingIndex(source, from, quote) {
  for (let at = from; at < source.length; at += 1) {
    if (source[at] === "\\") at += 1;
    else if (source.startsWith(quote, at)) return at;
  }
  return -1;
}

function literalAt(source, from, mustEndArgument) {
  const quote = QUOTES.find((candidate) => source.startsWith(candidate, from));
  if (quote === undefined) return null;
  const end = closingIndex(source, from + quote.length, quote);
  if (end === -1) return null;
  if (mustEndArgument && !ARGUMENT_END.test(source.slice(end + quote.length))) return null;
  return unescapeLiteral(source.slice(from + quote.length, end));
}

function commandAfter(code, match) {
  const tagged = match[0].endsWith("`");
  const from = match.index + match[0].length - (tagged ? 1 : 0);
  return tagged ? literalAt(code, from, false) : literalAt(code, from + (/^\s*/.exec(code.slice(from))[0].length), true);
}

export function shellCommandsOfCode(code) {
  if (typeof code !== "string") return [];
  return [...code.matchAll(CALL_START)].map((match) => commandAfter(code, match)).filter((command) => command !== null && command.trim() !== "");
}

const quoted = (value) => `'${String(value).replaceAll("'", "'\\''")}'`;
const text = (value) => (typeof value === "string" && value !== "" ? value : null);
const strings = (value) => (Array.isArray(value) ? value.filter((item) => text(item) !== null) : []);

function option(name, value) {
  const given = text(value);
  return given === null ? [] : [name, quoted(given)];
}

const repeated = (name, values) => strings(values).flatMap((value) => [name, quoted(value)]);

function pullRequestCreate(input) {
  const flags = [...option("--repo", input.repo), ...option("--base", input.base), ...option("--head", input.head)];
  if (input.draft === true) flags.push("--draft");
  if (input.fill === true) flags.push("--fill");
  flags.push(...option("--title", input.title), ...option("--body", input.body));
  flags.push(...repeated("--reviewer", input.reviewer), ...repeated("--assignee", input.assignee), ...repeated("--label", input.label));
  return ["gh", "pr", "create", ...flags].join(" ");
}

function pullRequestCheckout(input) {
  const targets = strings(Array.isArray(input.pr) ? input.pr : [input.pr]).map(quoted);
  const flags = [...option("--repo", input.repo)];
  if (input.force === true) flags.push("--force");
  return ["gh", "pr", "checkout", ...targets, ...flags].join(" ");
}

function pullRequestPush(input) {
  const flags = input.forceWithLease === true ? ["--force-with-lease"] : [];
  const branch = text(input.branch);
  return ["git", "push", ...flags, "origin", branch === null ? "HEAD" : quoted(branch)].join(" ");
}

function pullRequestUpdate(input) {
  if (input.state !== undefined && !PULL_REQUEST_STATES.includes(input.state)) return UNREADABLE_GITHUB_CALL;
  const targets = strings(Array.isArray(input.pr) ? input.pr : [input.pr]).map(quoted);
  const verb = (name, ...flags) => ["gh", "pr", name, ...targets, ...flags, ...option("--repo", input.repo)].join(" ");
  const edits = [input.title, input.body, input.base, input.reviewer, input.assignee, input.label];
  const commands = [];
  if (input.state === "open") commands.push(verb("reopen"));
  if (edits.some((value) => value !== undefined)) {
    commands.push(verb("edit", ...option("--title", input.title), ...option("--base", input.base), ...option("--body", input.body), ...repeated("--add-reviewer", input.reviewer), ...repeated("--add-assignee", input.assignee), ...repeated("--add-label", input.label)));
  }
  if (input.draft !== undefined) commands.push(verb("ready", ...(input.draft === false ? [] : ["--undo"])));
  if (input.state === "closed") commands.push(verb("close"));
  return (commands.length === 0 ? [verb("edit")] : commands).join("\n");
}

const GITHUB_COMMANDS = Object.freeze({ pr_create: pullRequestCreate, pr_update: pullRequestUpdate, pr_checkout: pullRequestCheckout, pr_push: pullRequestPush });

function unknownOperation(op, input) {
  const verb = ["gh", ...op.split("_").filter((word) => word !== ""), ...option("--repo", input.repo)].join(" ");
  return `${verb}\n${UNREADABLE_GITHUB_CALL}`;
}

export function githubCommand(input) {
  const op = text(input?.op);
  if (op === null || GITHUB_READ_OPS.includes(op)) return null;
  return Object.hasOwn(GITHUB_COMMANDS, op) ? GITHUB_COMMANDS[op](input) : unknownOperation(op, input);
}

const GITLAB_COMMANDS = Object.freeze({ mr_push: pullRequestPush });

export function gitlabCommand(input) {
  const op = text(input?.op);
  return op !== null && Object.hasOwn(GITLAB_COMMANDS, op) ? GITLAB_COMMANDS[op](input) : null;
}

const UNREADABLE_DEBUG_CALL = "$(unreadable debug call)";
const EXPRESSION_CONTEXTS = Object.freeze(["watch", "hover", "variables", "clipboard"]);
const PLAIN_WORD = /^[A-Za-z0-9_@%+:,./-]+$/;
const shellWord = (value) => (PLAIN_WORD.test(value) ? value : quoted(value));

function launchCommand(input) {
  const program = text(input.program);
  const args = input.args ?? [];
  if (program === null || !Array.isArray(args) || !args.every((arg) => typeof arg === "string")) return UNREADABLE_DEBUG_CALL;
  return [program, ...args].map(shellWord).join(" ");
}

export function debugCommand(input) {
  const action = typeof input?.action === "string" ? input.action.toLowerCase() : null;
  if (action === "launch") return launchCommand(input);
  if (action === "custom_request") return UNREADABLE_DEBUG_CALL;
  if (action === "evaluate") return EXPRESSION_CONTEXTS.includes(input.context) ? null : UNREADABLE_DEBUG_CALL;
  return null;
}
