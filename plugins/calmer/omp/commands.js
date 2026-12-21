const CALL_START = /\bsh\s*(?:\(|`)/g;
const ARGUMENT_END = /^\s*[,)]/;
const QUOTES = ["\"\"\"", "'''", "\"", "'", "`"];
const TEMPLATE_QUOTE = "`";
const ESCAPE = /\\(?:x(?<hex>[0-9A-Fa-f]{2})|u(?<unicode>[0-9A-Fa-f]{4})|u\{(?<braced>[0-9A-Fa-f]+)\}|(?<octal>[0-3][0-7]{0,2}|[4-7][0-7]?)|(?<other>\r\n|[\s\S]))/g;
const LINE_BREAK = /\r\n?/g;
const DECIMAL_DIGIT = /[0-9]/;
const CHARACTER_ESCAPES = Object.freeze({ n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", v: "\v" });
const LINE_CONTINUATIONS = Object.freeze(["\n", "\r", "\r\n", "\u2028", "\u2029"]);
const MAX_CODE_POINT = 0x10ffff;
const PYTHON_ONLY_ESCAPES = Object.freeze(["N", "U", "a"]);
const PYTHON_LONG_OCTAL = /^[4-7][0-7]{2}$/;
const KEPT_BY_PYTHON = /[^A-Za-z0-9\\'"]/;
const GITHUB_READ_OPS = Object.freeze(["repo_view", "file_read", "search_issues", "search_prs", "search_code", "search_commits", "search_repos", "run_watch"]);
const UNREADABLE_EVAL_CALL = "$(unreadable eval call)";
const UNREADABLE_GITHUB_CALL = "$(unreadable github call)";
const PULL_REQUEST_STATES = Object.freeze(["open", "closed"]);

function decodedEscape({ hex, unicode, braced, octal, other }, inTemplate, nextCharacter) {
  const digits = hex ?? unicode ?? braced;
  if (digits !== undefined) {
    const codePoint = Number.parseInt(digits, 16);
    return codePoint > MAX_CODE_POINT ? null : String.fromCodePoint(codePoint);
  }
  if (octal !== undefined) {
    if (PYTHON_LONG_OCTAL.test(octal + nextCharacter)) return null;
    const rejectedInTemplate = octal !== "0" || DECIMAL_DIGIT.test(nextCharacter);
    return inTemplate && rejectedInTemplate ? null : String.fromCharCode(Number.parseInt(octal, 8));
  }
  if (other === "x" || other === "u" || (inTemplate && (other === "8" || other === "9"))) return null;
  if (PYTHON_ONLY_ESCAPES.includes(other)) return null;
  if (LINE_CONTINUATIONS.includes(other)) return "";
  if (!inTemplate && KEPT_BY_PYTHON.test(other)) return null;
  return CHARACTER_ESCAPES[other] ?? other;
}

const sourceText = ({ body }) => body.replace(LINE_BREAK, "\n");

function unescapeLiteral(literal) {
  const inTemplate = literal.quote === TEMPLATE_QUOTE;
  const source = sourceText(literal);
  let text = "";
  let copiedUpTo = 0;
  for (const escape of source.matchAll(ESCAPE)) {
    const end = escape.index + escape[0].length;
    const decoded = decodedEscape(escape.groups, inTemplate, source[end] ?? "");
    if (decoded === null) return null;
    text += source.slice(copiedUpTo, escape.index) + decoded;
    copiedUpTo = end;
  }
  return text + source.slice(copiedUpTo);
}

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
  return { quote, body: source.slice(from + quote.length, end) };
}

function commandAfter(code, match) {
  const tagged = match[0].endsWith("`");
  const from = match.index + match[0].length - (tagged ? 1 : 0);
  const literal = literalAt(code, tagged ? from : from + /^\s*/.exec(code.slice(from))[0].length, !tagged);
  if (literal === null) return null;
  return tagged ? sourceText(literal) : (unescapeLiteral(literal) ?? UNREADABLE_EVAL_CALL);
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
