const GH_GROUPS = new Set(["api", "issue", "pr", "repo", "label", "project", "run", "release", "workflow", "search"]);
const GIT_COMMANDS = new Set(["worktree", "merge-tree", "branch", "rev-parse", "symbolic-ref", "update-ref", "status", "for-each-ref", "fetch", "check-ref-format"]);
const GIT_WORKTREE_SUBS = new Set(["add", "list"]);
const WORD = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const CONTROL = /[\u0000-\u001f\u007f]/;
const CHECK_WORD = /^[A-Za-z0-9._/:=@+][A-Za-z0-9._/:=@+-]*$/;
const REST_PATH = /^[A-Za-z0-9._~][A-Za-z0-9._~/?&=-]*$/;

const isWord = (value) => typeof value === "string" && WORD.test(value);
const isOperand = (value) => typeof value === "string" && value !== "" && !value.startsWith("-") && !CONTROL.test(value);
const same = (args, ...expected) => args.length === expected.length && expected.every((value, index) => args[index] === value);
const helpFor = (args, flag, min, max) => args.length >= min && args.length <= max && args.at(-1) === flag && args.slice(0, -1).every(isWord);

const line = (id, say, tools, test) => Object.freeze({ id, say, tools: Object.freeze(tools), test });
const request = (id, say) => Object.freeze({ id, say });

export const ALLOWLIST = Object.freeze([
  line("gh-version", "gh --version", ["gh"], (args) => same(args, "--version")),
  line("gh-group-help", "gh <group> --help", ["gh"], (args) => args.length === 2 && GH_GROUPS.has(args[0]) && args[1] === "--help"),
  line("gh-command-help", "gh <group> <command> --help", ["gh"], (args) => args.length === 3 && GH_GROUPS.has(args[0]) && isWord(args[1]) && args[2] === "--help"),
  line("git-version", "git --version", ["git"], (args) => same(args, "--version")),
  line("git-command-help", "git <command> -h", ["git"], (args) => args.length === 2 && GIT_COMMANDS.has(args[0]) && args[1] === "-h"),
  line("git-worktree-help", "git worktree <add|list> -h", ["git"], (args) => args.length === 3 && args[0] === "worktree" && GIT_WORKTREE_SUBS.has(args[1]) && args[2] === "-h"),
  line("git-worktree-list", "git worktree list --porcelain", ["git"], (args) => same(args, "worktree", "list", "--porcelain")),
  line("claude-version", "claude --version", ["claude"], (args) => same(args, "--version")),
  line("codex-version", "codex --version", ["codex"], (args) => same(args, "--version")),
  line("omp-version", "omp --version", ["omp"], (args) => same(args, "--version")),
  line("client-help", "<client> --help", ["claude", "codex", "omp"], (args) => same(args, "--help")),
  line("claude-plugin-validate", "claude plugin validate <path>", ["claude"], (args) => args.length === 3 && args[0] === "plugin" && args[1] === "validate" && isOperand(args[2])),
  line("client-plugin-help", "<client> plugin ... --help", ["claude", "codex", "omp"], (args) => args[0] === "plugin" && helpFor(args, "--help", 2, 5)),
  line("codex-execpolicy", "codex execpolicy check --rules <file> <words>", ["codex"], (args) => args.length >= 5 && same(args.slice(0, 3), "execpolicy", "check", "--rules") && isOperand(args[3]) && args.slice(4).every((word) => CHECK_WORD.test(word))),
  request("rest-get", "a REST GET to a plain path"),
  request("graphql-query", "a GraphQL query: Ping by name, or an introspection of the schema"),
]);

const verdictFor = (id) => ({ allowed: true, line: id, why: ALLOWLIST.find((entry) => entry.id === id).say });
const refusal = (why) => ({ allowed: false, line: null, why });

export function commandAllowed(argv) {
  if (!Array.isArray(argv) || argv.length === 0 || !argv.every((part) => typeof part === "string")) return refusal("the command is not a list of words");
  const [tool, ...args] = argv;
  const found = ALLOWLIST.find((entry) => entry.tools?.includes(tool) === true && entry.test(args));
  return found === undefined ? refusal("this command is not on the read-only list") : verdictFor(found.id);
}

const isRestPath = (path) => typeof path === "string" && REST_PATH.test(path) && !path.includes("..") && !path.includes("//") && !/^graphql(?:[/?]|$)/.test(path);

export function restAllowed(method, path) {
  if (typeof method !== "string" || method.toUpperCase() !== "GET") return refusal("only a GET is a read");
  return isRestPath(path) ? verdictFor("rest-get") : refusal("the path must be a plain relative path");
}

const PING_HEAD = /^\s*query\s+Ping\s*\{\s*__typename\s*\}/;
const WRITE_WORD = /\b(?:mutation|subscription)\b/;

function skipComment(text, from) {
  const end = text.indexOf("\n", from);
  return end === -1 ? text.length : end;
}

function skipString(text, from) {
  if (text.startsWith('"""', from)) {
    const end = text.indexOf('"""', from + 3);
    return end === -1 ? -1 : end + 2;
  }
  let at = from + 1;
  while (at < text.length && text[at] !== '"' && text[at] !== "\n") at += text[at] === "\\" ? 2 : 1;
  return text[at] === '"' ? at : -1;
}

function stripLiterals(text) {
  let bare = "";
  for (let at = 0; at < text.length; at += 1) {
    if (text[at] === "#") {
      at = skipComment(text, at);
      bare += "\n";
    } else if (text[at] === '"') {
      at = skipString(text, at);
      if (at === -1) return null;
      bare += '""';
    } else bare += text[at];
  }
  return bare;
}

function topLevel(bare) {
  const fields = [];
  let depth = 0;
  let parens = 0;
  let operations = 0;
  let token = "";
  const flush = () => {
    if (token !== "") fields.push(token);
    token = "";
  };
  for (const char of bare) {
    if (char === "(") parens += 1;
    if (parens > 0) {
      if (char === "(" && depth === 1) flush();
      if (char === ")") parens -= 1;
      continue;
    }
    if (char === "{") {
      if (depth === 0) operations += 1;
      if (depth === 1) flush();
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth < 0) return null;
    } else if (depth === 1 && /\w/.test(char)) token += char;
    else if (depth === 1) {
      flush();
      if (char === ":") fields.pop();
    }
  }
  return depth === 0 && parens === 0 ? { operations, fields } : null;
}

function isIntrospection(bare) {
  const found = topLevel(bare);
  return found !== null && found.operations === 1 && found.fields.length > 0 && found.fields.every((name) => name === "__type" || name === "__schema");
}

export function graphqlAllowed(call) {
  const query = call !== null && typeof call === "object" ? call.query : undefined;
  if (typeof query !== "string" || query.trim() === "") return refusal("the request holds no query");
  const bare = stripLiterals(query);
  if (bare === null) return refusal("the query has a string that never ends");
  if (call.operationName === "Ping") return PING_HEAD.test(bare) ? verdictFor("graphql-query") : refusal("the operation that runs is not the plain Ping");
  if (call.operationName !== undefined && call.operationName !== null) return refusal("only Ping may be named as the operation to run");
  if (WRITE_WORD.test(bare)) return refusal("a document with a mutation never goes without Ping named");
  return isIntrospection(bare) ? verdictFor("graphql-query") : refusal("the query reads something other than the schema");
}
