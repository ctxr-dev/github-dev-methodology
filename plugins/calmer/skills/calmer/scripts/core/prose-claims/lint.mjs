import { codeLines, joinContinuations } from "./code-lines.mjs";

export const HARNESS_WORDS = Object.freeze([
  "xd://", "AskUserQuestion", "ExitPlanMode", "EnterPlanMode", "TodoWrite", "SendMessage", "NotebookEdit", "request_user_input", "apply_patch", "update_plan", "view_image",
  "formDialog", "registerCommand", "sendUserMessage",
]);

const RAW_READS = Object.freeze([
  /\bgh\s+pr\s+view\b[^\n]*--comments\b/,
  /\bgh\s+pr\s+view\b[^\n]*--json[= ]\S*\b(?:comments|reviews)\b/,
  /\bgh\s+api\b[^\n]*\/(?:comments|reviews)(?=[\s"'`?]|$)/,
  /\breviewThreads\b/,
  /\bgh\s+run\s+view\b[^\n]*--log/,
]);

const COMMIT = /\bgit\s+(?:-C\s+\S+\s+)?commit\b/;
const MESSAGE_FLAG = /(?:^|\s)(?:-[a-zA-Z]*[mFC]|--message|--file|--reuse-message|--no-edit)(?=\s|=|$)/;
const LIVE_TEXT = /\$\(|`|\$\{|<</;

export function harnessProblems(text) {
  return HARNESS_WORDS.filter((word) => text.includes(word)).map((word) => `names the client-only tool ${word}`);
}

export function rawReadProblems(text) {
  return joinContinuations(text)
    .split("\n")
    .filter((line) => RAW_READS.some((pattern) => pattern.test(line)))
    .map((line) => `holds a raw read of review text or a log, which only calmer pr read may do: ${line.trim()}`);
}

export function commitProblems(text) {
  return codeLines(text)
    .filter((line) => COMMIT.test(line))
    .flatMap((line) => {
      if (LIVE_TEXT.test(line)) return [`writes a commit message with a heredoc or a live substitution; use -m with single quotes or -F <file>: ${line.trim()}`];
      return MESSAGE_FLAG.test(line) ? [] : [`runs git commit with no -m or -F <file>: ${line.trim()}`];
    });
}

export const textProblems = (text) => [...harnessProblems(text), ...rawReadProblems(text), ...commitProblems(text)];
