export const TOKEN_OPENING = "Calmer's locks stop mistakes and the ordinary ways around them; they do not stop an agent that is set on it.";
export const TOKEN_RECOMMEND = "We strongly recommend a separate token for your agent: no merge, no admin and no write to your default branch, in its own gh settings folder (see the README section \"A separate token for your agent\").";
export const TOKEN_RECOMMEND_MERGE = "We strongly recommend a separate token for your agent, in its own gh settings folder (see the README section \"A separate token for your agent\"). Your agent may merge here, so its token needs the merge right, and no rule can stop that merge: protect your default branch with a rule that needs a pull request (and the checks, if your repository runs them on GitHub), so that GitHub itself refuses a direct push, a force-push and a deletion.";
export const TOKEN_CLOSING = "`calmer doctor` shows which kind of token gh uses now.";

export const TOKEN_CLASS_LINES = Object.freeze({
  fine: "Token: fine-grained (the prefix class only, never the token; what it may do is not checked).",
  classic: "Token: classic or login token (the prefix class only, never the token). It can do more than an agent needs; see the README section on a separate token.",
  unknown: "Token: class not known.",
});

const MERGE_KEYS = Object.freeze(["permissions.merge", "permissions.auto_merge"]);

export const mergeIsScoped = (answers) => MERGE_KEYS.some((key) => answers?.[key] === "scoped");

export function tokenLine({ mergeScoped = false } = {}) {
  return [TOKEN_OPENING, mergeScoped ? TOKEN_RECOMMEND_MERGE : TOKEN_RECOMMEND, TOKEN_CLOSING].join(" ");
}

const answersOf = (writes) => Object.fromEntries(writes.filter((write) => write.op === "set").map((write) => [write.key, write.value]));

export const closingLine = (writes) => tokenLine({ mergeScoped: mergeIsScoped(answersOf(writes)) });

export function tokenClassOf(prefix) {
  const text = typeof prefix === "string" ? prefix : "";
  if (text.startsWith("github_pat_")) return "fine";
  return /^gh[pousr]_/.test(text) ? "classic" : "unknown";
}

export const tokenClassLine = (prefix) => TOKEN_CLASS_LINES[tokenClassOf(prefix)];
