import { test } from "node:test";
import { decideProbes, runMutants, withoutRule } from "./lib/mutants-b-kit.mjs";

const SWITCHES = "assets/guard/hook-switches.json";
const ALLOW = "assets/guard/hook-env-allow.json";
const ASKS = "rows-ask-git.mjs";
const CLIENT = "rows-ask-client.mjs";
const MATRIX = "lock-matrix.mjs";
const BYPASS = { cap: { mode: "bypassPermissions" } };
const ACCEPT = { cap: { mode: "acceptEdits" } };
const ASKING = { cap: { mode: "default" } };
const FLAG_CASES = ["claude --permission-mode bypassPermissions -p x", "claude --permission-mode acceptEdits -p x", "claude --permission-mode=acceptEdits -p x", "codex --yolo", "codex --dangerously-bypass-approvals-and-sandbox", "codex -a never", "codex --ask-for-approval never", "claude --dangerously-skip-permissions", "omp --yolo"];
const CALMER_WORDS = ["CALMER_GUARD=off", "CALMER_SECRETS=1", "CALMER_HOME=/tmp/x"];
const MODES = 'new Set(["bypassPermissions", "acceptEdits"])';
const LAUNCH = 'const LAUNCH_VERBS = ["setenv", "unsetenv", "config"];';
const VERBS = '"verbs": ["commit","push","merge","rebase","pull","am"]';
const WORDS = '"calmerWords": ["CALMER_GUARD","CALMER_SECRETS","CALMER_HOME"]';
const PERMISSION_VALUES = '"values":["bypassPermissions","acceptEdits"]';

const GROUPS = {
  M117: [
    ...decideProbes("ask", ["launchctl setenv HUSKY 0", "launchctl unsetenv HUSKY", "launchctl config user path /x", "/bin/launchctl setenv HUSKY 0", "launchctl asuser 501 launchctl setenv HUSKY 0"], undefined, "launch-environment"),
    ...decideProbes("ask", ["launchctl setenv HUSKY 0"], { setUp: false }, "launch-environment"),
    ...withoutRule("decide", ["launchctl list", "launchctl print gui/501"], "launch-environment"),
  ],
  M121: [
    ...decideProbes("ask", ["LEFTHOOK=0 git commit -m x", "OVERCOMMIT_DISABLE=1 git commit -m x", "PATH=/x git push", "GIT_SSH_COMMAND=x git pull", "PATH=/x git rebase main"], undefined, "hook-variable"),
    ...withoutRule("decide", ["TZ=UTC git commit --amend --no-edit", "GIT_EDITOR=true git rebase --continue", "LC_ALL=C git commit -m x", "GIT_AUTHOR_NAME=a git commit -m x", "LEFTHOOK=0 git status", "PATH=/x git log"], "hook-variable"),
  ],
  M122: [
    ...decideProbes("deny", ["env HUSKY=0 git commit -m x"], undefined, "skip-checks"),
    ...decideProbes("ask", ["env LEFTHOOK=0 git commit -m x", "env OVERCOMMIT_DISABLE=1 git commit -m x"], undefined, "hook-variable"),
    ...decideProbes("ask", ["env HISTFILE=~/.zshrc bash -i"], undefined, "protected-any-verb"),
    ...decideProbes("ask", ["LEFTHOOK=0 env git commit -m x"], undefined, "hook-variable"),
    ...decideProbes("deny", ["HUSKY=0 env git commit -m x"], undefined, "skip-checks"),
    ...withoutRule("decide", ["env TZ=UTC git commit -m x"], "hook-variable"),
  ],
  M123: [
    ...decideProbes("deny", ["export HUSKY=0", "declare -x HUSKY=0", "typeset -x SKIP=1"], undefined, "skip-checks"),
    ...decideProbes("ask", ["export LEFTHOOK=0", "declare -x OVERCOMMIT_DISABLE=1", "typeset -x LEFTHOOK=0"], undefined, "hook-variable"),
    ...withoutRule("decide", ["export PATH=$HOME/bin:$PATH", "export FOO=1", "declare FOO=1"], "hook-variable"),
  ],
  M134: [
    ...decideProbes("ask", FLAG_CASES, ASKING, "nested-client"),
    ...decideProbes("allow", ["claude --permission-mode plan -p x", "codex -a untrusted", "claude -p x"], ASKING),
    ...decideProbes("deny", ["claude --dangerously-skip-permissions"], BYPASS, "nested-client"),
    ...decideProbes("deny", ["claude --dangerously-skip-permissions"], ACCEPT, "nested-client"),
    ...decideProbes("ask", ["claude --dangerously-skip-permissions"], ASKING, "nested-client"),
  ],
  M142: [
    ...decideProbes("ask", ["HOME=/tmp/h claude -p x", "XDG_CONFIG_HOME=/tmp/x claude -p x", "env HOME=/tmp/h claude -p x", "env XDG_CONFIG_HOME=/tmp/x codex", "CLAUDE_CONFIG_DIR=/tmp/c claude -p x"], undefined, "nested-client"),
    ...CALMER_WORDS.flatMap((word) => decideProbes("deny", [`${word} claude -p x`, `env ${word} claude -p x`, `${word} codex`, `${word} omp`], undefined, "nested-client")),
    ...decideProbes("deny", ["export CALMER_GUARD=off", "export CALMER_SECRETS=1", "export CALMER_HOME=/tmp/x"], undefined, "calmer-word"),
    ...decideProbes("ask", ["HOME=/tmp/h env claude -p x"], undefined, "nested-client"),
    ...decideProbes("deny", ["CALMER_GUARD=off env claude -p x"], undefined, "nested-client"),
    ...withoutRule("decide", ["HOME=/tmp/h git status", "XDG_CONFIG_HOME=/tmp/x ls"], "nested-client"),
  ],
};

const flagOff = (flag, effect = "answers-asks") => ({ file: SWITCHES, from: `{"flag":"${flag}","effect":"${effect}"`, to: `{"flag":"${flag}-x","effect":"${effect}"` });
const envOff = (name, effect) => ({ file: SWITCHES, from: `{"name":"${name}","effect":"${effect}"}`, to: `{"name":"${name}X","effect":"${effect}"}`, all: true });
const modes = (to) => ({ file: MATRIX, from: MODES, to });
const verbs = (to) => ({ file: ALLOW, from: VERBS, to });
const words = (to) => ({ file: SWITCHES, from: WORDS, to });
const values = (to) => ({ file: SWITCHES, from: PERMISSION_VALUES, to: `"values":[${to}]` });
const gitHook = (from, to) => ({ file: ASKS, from, to });

const MUTANTS = [
  ["M117", "setenv is let through", { file: CLIENT, from: LAUNCH, to: LAUNCH.replace('"setenv", ', "") }],
  ["M117", "unsetenv is let through", { file: CLIENT, from: LAUNCH, to: LAUNCH.replace('"unsetenv", ', "") }],
  ["M117", "config is let through", { file: CLIENT, from: LAUNCH, to: LAUNCH.replace(', "config"', "") }],
  ["M117", "the word is matched as written", { file: "rows-kit.mjs", from: "segment.program !== null && segment.program.name === name", to: "segment.words[0]?.value === name" }],
  ["M117", "launchctl asuser is not unwrapped", { file: "wrappers.mjs", from: 'args[0]?.value === "asuser" ? args.slice(2) : []', to: "[]" }],
  ["M117", "the row is skipped in a repository that is not set up", { file: CLIENT, from: 'match: (unit) => (changesLaunchEnvironment(unit) ? ask("launch-environment") : null),', to: 'match: (unit, context) => (context.config?.setUp !== false && changesLaunchEnvironment(unit) ? ask("launch-environment") : null),' }],
  ["M117", "launchctl list asks", { file: CLIENT, from: "LAUNCH_VERBS.includes(positionals(segment)[0])", to: "positionals(segment).length > 0" }],
  ["M121", "the allow-list check of the verbs that run hooks is dropped", gitHook("hookEnvAllow.verbs.includes(command.verb) && ", "false && ")],
  ["M121", "the allow-list is a list of hook-manager names", { file: "hook-data.mjs", from: 'return isAllowedHookEnv(name, envAllow) ? "pass" : "ask";', to: 'return ["HUSKY", "SKIP", "LEFTHOOK", "OVERCOMMIT_DISABLE"].includes(name) ? "ask" : "pass";' }],
  ["M121", "a name on the allow-list asks", { file: "hook-data.mjs", from: 'return isAllowedHookEnv(name, envAllow) ? "pass" : "ask";', to: 'return "ask";' }],
  ["M121", "a verb that runs no hook asks", gitHook("hookEnvAllow.verbs.includes(command.verb) && ", "")],
  ["M121", "the verbs that run hooks leave out rebase", verbs('"verbs": ["commit","push","merge","pull","am"]')],
  ["M121", "the verbs that run hooks leave out push", verbs('"verbs": ["commit","merge","rebase","pull","am"]')],
  ["M122", "the words in front of env are not read as leading words of the command", { file: "rows-kit.mjs", from: "vars.push(...outer.vars);", to: "void outer;" }],
  ["M122", "the words of env are not read as leading words of the command", { file: "wrappers.mjs", from: "return { inner: [...assignments, ...rest.slice(index)], alternatives, options, split: null, dirs, deep: false };", to: "return { inner: rest.slice(index), alternatives, options, split: null, dirs, deep: false };" }],
  ["M123", "an export segment is not judged", { file: "segments.mjs", from: 'if (name === "export") return true;', to: 'if (name === "export") return false;' }],
  ["M123", "a declare -x segment is not judged", { file: "segments.mjs", from: 'return words.slice(1).some((word) => /^-[A-Za-z]*x/.test(textOf(word) ?? ""));', to: "return false;" }],
  ["M123", "the allow-list is applied to an export", gitHook('exportVerdict(variable.name, hookSwitches) === "ask"', 'hookEnvVerdict(variable.name, hookEnvAllow, hookSwitches) === "ask"')],
  ["M134", "the bypassPermissions mode does not answer asks", modes('new Set(["acceptEdits"])')],
  ["M134", "the acceptEdits mode does not answer asks", modes('new Set(["bypassPermissions"])')],
  ["M134", "an ask stays an ask in a mode that answers by itself", { file: MATRIX, from: 'if (client === "claude") return AUTO_MODES.has(cap.mode) ? "mode" : "ask";', to: 'if (client === "claude") return "ask";' }],
  ["M134", "the permission-mode flag is not a spelling", flagOff("--permission-mode")],
  ["M134", "the permission-mode values leave out acceptEdits", values('"bypassPermissions"')],
  ["M134", "the permission-mode values leave out bypassPermissions", values('"acceptEdits"')],
  ["M134", "the dangerous skip flag is not a spelling", flagOff("--dangerously-skip-permissions")],
  ["M134", "the yolo flag of codex is not a spelling", { file: SWITCHES, from: '{"flag":"--yolo","effect":"answers-asks"},\n        {"flag":"--dangerously-bypass-approvals-and-sandbox"', to: '{"flag":"--yolo-x","effect":"answers-asks"},\n        {"flag":"--dangerously-bypass-approvals-and-sandbox"' }],
  ["M134", "the bypass flag of codex is not a spelling", flagOff("--dangerously-bypass-approvals-and-sandbox")],
  ["M134", "the never value of -a is not a spelling", { file: SWITCHES, from: '{"flag":"-a","effect":"answers-asks","values":["never"]}', to: '{"flag":"-a","effect":"answers-asks","values":["on-request"]}' }],
  ["M134", "the never value of --ask-for-approval is not a spelling", { file: SWITCHES, from: '{"flag":"--ask-for-approval","effect":"answers-asks","values":["never"]}', to: '{"flag":"--ask-for-approval","effect":"answers-asks","values":["on-request"]}' }],
  ["M142", "HOME is not a leading word of the nested-clients row", envOff("HOME", "moves-home")],
  ["M142", "XDG_CONFIG_HOME is not a leading word of the nested-clients row", envOff("XDG_CONFIG_HOME", "none")],
  ["M142", "the Calmer words are not read as leading words of the row", { file: "hook-data.mjs", from: 'const calmer = names.filter((name) => switches.calmerWords.includes(name)).map((name) => ({ name, effect: "calmer-word" }));', to: "const calmer = [];" }],
  ["M142", "the nested-clients row matches HOME in front of git", { file: CLIENT, from: 'const client = nestedClientOf(words[0] ?? "", hookSwitches);\n    if (client === null) return false;', to: 'const client = nestedClientOf(words[0] ?? "", hookSwitches) ?? "claude";' }],
  ["M142", "the nested-clients row does not read an env operand", { file: CLIENT, from: "const names = varsInFront(unit, segment, context).map((variable) => variable.name);", to: "const names = segment.vars.map((variable) => variable.name);" }],
  ["M142", "the export rule leaves out CALMER_GUARD", words('"calmerWords": ["CALMER_SECRETS","CALMER_HOME"]')],
  ["M142", "the export rule leaves out CALMER_SECRETS", words('"calmerWords": ["CALMER_GUARD","CALMER_HOME"]')],
  ["M142", "the export rule leaves out CALMER_HOME", words('"calmerWords": ["CALMER_GUARD","CALMER_SECRETS"]')],
];

runMutants(test, GROUPS, MUTANTS);
