import { findRefused } from "../text-classes.mjs";

const isHidden = (text) => text.split("\n").some((line) => findRefused(line).length > 0);

const section = (heading, lines) => (lines.length === 0 ? [] : [heading, ...lines]);

export function contributionQuestion(preview, tail) {
  const commits = preview.commits ?? [];
  const messages = preview.messages ?? [];
  const paths = preview.paths ?? [];
  const diff = (preview.diff ?? "").replace(/\n$/, "");
  const terminalOnly = isHidden(diff) || messages.some(isHidden);
  const shownDiff = terminalOnly ? "" : diff;
  const shownMessages = terminalOnly ? [] : messages;
  const sends = commits.length + " commits (" + preview.diffStat + "), " + preview.writes.join(" and ") + ", " + (preview.redaction?.masked ?? 0) + " values masked.";
  const lines = [
    "Title: " + preview.title,
    preview.body,
    "Send this contribution? " + sends + " " + tail(preview),
    ...section("Diff:", shownDiff === "" ? [] : [shownDiff]),
    ...section("Commit messages:", shownMessages.map((message, at) => (commits[at] ?? "").split(" ")[0] + "\n" + message)),
    ...section("Changed files:", paths),
    ...(preview.branch ? ["Branch: " + preview.branch] : []),
  ];
  const parts = [preview.title, preview.body, ...commits, preview.diffStat, ...preview.writes, ...paths, ...(preview.branch ? [preview.branch] : []), ...(shownDiff === "" ? [] : [shownDiff]), ...shownMessages];
  return { parts, text: lines.join("\n"), terminalOnly };
}
