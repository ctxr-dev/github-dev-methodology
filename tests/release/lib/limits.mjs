import { readText } from "./files.mjs";

export const LIMITS = [
  { id: "guard-rail", says: "the locks are a guard rail and not a security boundary", fragments: ["Calmer's locks are a guard rail, not a security boundary"] },
  { id: "agent-token", says: "the separate token of the agent is the one thing that holds", fragments: ["A separate token for your agent. This is the one thing that holds when everything else fails"] },
  { id: "server-barrier", says: "the token and the rulesets are what hold against an agent that gets past the hooks", fragments: ["What holds against an agent that gets past the hooks is on the server", "the rulesets of your repositories"] },
  { id: "rulesets-hold", says: "what the rulesets hold: a pull request on the default branch, no force-push, no deletion and no moved tag", fragments: ["What the rulesets hold", "pull request", "force-push", "release tag"] },
  { id: "merge-token", says: "a pull request rule does not stop an agent whose token may merge", fragments: ["A pull request rule on your default branch does not stop an agent whose token may merge"] },
  { id: "admin-login-ends", says: "the no-admin-login check covers the agent's gh folder and the environment and only warns about the default gh folder and the keychain", fragments: ["the default gh folder and the keychain are only warned about", "another settings folder, ~/.netrc, ~/.git-credentials or a project .env is not checked"] },
  { id: "owner-merge-list", says: "the owner-merge list is protected on this machine and not on the server", fragments: ["the files that only the owner may merge", "npm run merge and the hook", "not by a rule on the server"] },
  { id: "hidden-commands", says: "a program can run a command that the text of a call does not show", fragments: ["a program that your agent writes or starts can run a command that the text does not show"] },
  { id: "switch-commands", says: "a detached program can run the commands that switch the checks off", fragments: ["can run the commands that switch Calmer's checks off"] },
  { id: "detached-init", says: "a detached program can run calmer init on a machine that is not set up", fragments: ["it can run `calmer init` on a machine that is not yet set up"] },
  { id: "switch-file", says: "the switch file is in the folder that the sentinel names", fragments: ["the file that holds that end time is in the folder that ~/.calmer.configured names"] },
  { id: "built-path", says: "a path that a program builds, reads from a file or an archive member or receives on standard input is not checked", fragments: ["A path that a program works out for itself", "or gets on its standard input is not checked"] },
  { id: "reader-lookalike", says: "a program named like a reader earlier on the PATH can write protected files", fragments: ["A program that is named like a reader", "can write the files that Calmer protects"] },
  { id: "test-file-writes", says: "a test file or package script that writes a protected path is not read", fragments: ["A test file or a package script that writes a protected path is not read"] },
  { id: "text-from-file", says: "the question shows the command and not a text that comes from a file", fragments: ["the question that your client shows holds the command and not the text"] },
  { id: "opaque-git", says: "the commands that git runs because of a leading word or an option are opaque values", fragments: ["GIT_EDITOR=, GIT_SEQUENCE_EDITOR=", "git rebase -x", "core.sshCommand", "is not checked", "Calmer holds git -c, GIT_CONFIG_COUNT, EDITOR= and VISUAL= in front of a commit"] },
  { id: "startup-files", says: "a file that a startup file sources can set variables, and the banner and doctor name no variable outside their lists", fragments: ["A file that your shell startup files source can set variables in your launch environment", "they name no variable outside these lists"] },
  { id: "parallel-hook", says: "another plugin's hook for the same event can show the model the unmasked result", fragments: ["Another plugin's hook for the same event can show the model the unmasked result of a tool"] },
  { id: "race", says: "a background job or a second session can change a checked file or ref", fragments: ["through a background job or a second session"] },
  { id: "bot-comments", says: "a review bot that acts on comments can be told what to do", fragments: ["A review bot that acts on comments"] },
  { id: "bot-new-commits", says: "a review bot that reviews only the new commits may skip an old finding", fragments: ["A review bot that reviews only the new commits"] },
  { id: "free-text", says: "free text outside a review round is checked for secrets and nothing else", fragments: ["A text that your agent writes freely outside a review round"] },
  { id: "codex-unmasked", says: "Codex output (shell, patch and MCP) is not masked, and Calmer sends no other reply that hides it", fragments: ["Codex hooks mask no result: Codex ignores a replaced result", "Calmer sends no other reply that hides one", "shell, patch and MCP output reaches the model as it is"] },
  { id: "interpreter-text", says: "the text that a program of the interpreter table is given or reads from a file is scanned, and a token in a pipe into an interpreter goes out unread", fragments: ["the text that a program of the interpreter table is given or reads from a file (python3 -c, node -e, python3 script.py) scanned for a secret", "in a pipe into an interpreter"] },
  { id: "folder-bare-name", says: "a bare file name after a folder option is not followed and a path written in full is judged", fragments: ["A folder that a program changes for itself (env -C, git -C, make -C or npm --prefix) is not followed", "a bare file name after it", "a path written in full in a command that Calmer reads"] },
  { id: "codex-untrusted-hook", says: "Codex skips a hook with no trust record until the owner trusts it in /hooks, and the warning is at startup in the interactive CLI only", fragments: ["Codex skips a hook that has no trust record until you trust it in /hooks", "the interactive CLI prints a warning at startup", "codex exec prints none"] },
  { id: "codex-no-hook-tools", says: "Codex runs no hook for a hosted tool, a direct MCP App call or write_stdin input, and the hook does not see the workdir of a shell call", fragments: ["Codex runs no hook for a hosted tool such as web search", "write_stdin", "does not see the `workdir` of a shell call"] },
  { id: "integrity-tripwire", says: "the integrity list is a tripwire for accidents and partial updates and not protection", fragments: ["lists the hash of every plugin file in `integrity.json`", "a tripwire for accidents and partial updates, not protection"] },
];

export function limitProblems(root) {
  const text = readText(root, "README.md");
  if (text === null) return ["README.md is missing"];
  const lines = text.split("\n");
  return LIMITS
    .filter(({ fragments }) => !lines.some((line) => fragments.every((fragment) => line.includes(fragment))))
    .map(({ id, says }) => `README.md does not state the limit ${id}: ${says}`);
}
