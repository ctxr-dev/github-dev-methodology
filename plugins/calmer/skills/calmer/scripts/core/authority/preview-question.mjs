import { touchSentence } from "../preview.mjs";
import { contributionQuestion } from "./contribution-question.mjs";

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

const settingParts = (preview) => preview.touches.filter((touch) => touch.type === "config").map(touchSentence);
const removalParts = (preview) => [...preview.touches.filter((touch) => touch.type === "path").map((touch) => touch.ref), ...(preview.branches ?? [])];
const touchedText = (preview) => [...preview.touches.flatMap((touch) => [touch.ref, touch.from, touch.to].filter((part) => typeof part === "string")), ...(preview.branches ?? [])];

function changeQuestion(preview) {
  const settings = settingParts(preview);
  const removals = removalParts(preview);
  if (preview.touches.some((touch) => touch.type === "remote") || settings.length + removals.length === 0) return null;
  const asked = [];
  if (settings.length > 0) asked.push("Change these settings? " + settings.join("; "));
  if (removals.length > 0) asked.push("Remove these? " + removals.join("; "));
  return { parts: touchedText(preview), text: asked.join(" ") + " " + tail(preview) };
}

const isName = (value) => typeof value === "string" && value !== "";

function moveQuestion(preview) {
  const { from, to, keys } = preview;
  if (!isName(from) || !isName(to) || !Array.isArray(keys) || keys.length === 0 || !keys.every(isName)) return null;
  return { parts: [from, to, ...keys], text: "Move the settings of " + from + " to " + to + "? " + from + " keeps none of them: " + keys.join(", ") + ". " + tail(preview) };
}

const BUILDERS = { "pr-round": roundQuestion, "contribute-send": (preview) => contributionQuestion(preview, tail), "config-move": moveQuestion };

export const buildQuestion = (preview) => (BUILDERS[preview.kind] ?? changeQuestion)(preview);

const COMMANDS = {
  "pr-round": (preview) => "calmer pr round " + preview.pull + " --apply " + preview.id,
  "contribute-send": (preview) => "calmer contribute send --apply " + preview.id,
  cleanup: (preview) => "calmer cleanup --apply " + preview.id,
  "config-move": (preview) => "calmer config move " + preview.from + " " + preview.to + " --apply " + preview.id,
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
