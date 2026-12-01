import { askSentence } from "../preview.mjs";

export const LINE_COLUMNS = 80;

export const countLines = (text) => text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / LINE_COLUMNS)), 0);

export const fits = (text, limits) => (limits?.textMax == null || text.length <= limits.textMax) && (limits?.linesMax == null || countLines(text) <= limits.linesMax);

const tail = (preview) => "Preview " + preview.id + ", fingerprint " + preview.digest.slice(0, 8) + ".";
const closing = (preview) => preview.steps.filter((step) => step.startsWith("resolve")).length;

function roundQuestion(preview) {
  const replies = preview.replies.map((reply, at) => (at + 1) + ". " + reply);
  const counts = preview.replies.length + " replies, " + closing(preview) + " threads closed, " + preview.reviewers.length + " reviewers asked again, " + preview.failedRuns.length + " checks run again.";
  return { parts: preview.replies, text: [...replies, "Send this review round to GitHub? " + counts + " " + tail(preview)].join("\n") };
}

function contributionQuestion(preview) {
  const sends = preview.commits.length + " commits (" + preview.diffStat + "), " + preview.writes.join(" and ") + ", " + (preview.redaction?.masked ?? 0) + " values masked.";
  return {
    parts: [preview.title, preview.body, ...preview.commits, preview.diffStat, ...preview.writes],
    text: ["Title: " + preview.title, preview.body, "Send this contribution? " + sends + " " + tail(preview)].join("\n"),
  };
}

function changeQuestion(preview) {
  const touched = preview.touches.flatMap((touch) => [touch.ref, touch.from, touch.to].filter((part) => typeof part === "string"));
  const listed = askSentence(preview) || preview.touches.map((touch) => touch.type + " " + touch.ref).join("; ");
  return { parts: [...touched, ...(preview.branches ?? [])], text: "Apply this change? " + listed + ". " + tail(preview) };
}

const BUILDERS = { "pr-round": roundQuestion, "contribute-send": contributionQuestion };

export const buildQuestion = (preview) => (BUILDERS[preview.kind] ?? changeQuestion)(preview);

const COMMANDS = {
  "pr-round": (preview) => "calmer pr round " + preview.pull + " --apply " + preview.id,
  "contribute-send": (preview) => "calmer contribute send --apply " + preview.id,
  cleanup: (preview) => "calmer cleanup --apply " + preview.id,
};

function changeCommand(preview) {
  const config = preview.touches.find((touch) => touch.type === "config");
  return config === undefined ? "calmer config set --apply " + preview.id : "calmer config set " + config.ref + " " + config.to + " --apply " + preview.id;
}

export const commandOf = (preview) => (COMMANDS[preview.kind] ?? changeCommand)(preview);

const SHOWS = { "pr-round": "it shows every reply", "contribute-send": "it shows the whole text" };

export function tooLongSentence(preview) {
  const shows = SHOWS[preview.kind] ?? "it shows everything that it changes";
  return "this preview is longer than one question can show. Run " + String.fromCharCode(96) + commandOf(preview) + String.fromCharCode(96) + " in a terminal: " + shows + " and asks y or N. The text is in previews/" + preview.id + ".json in your Calmer home.";
}
