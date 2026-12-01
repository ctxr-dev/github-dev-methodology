import { readText } from "./files.mjs";
import { packageVersion } from "./versions.mjs";

export function changelogProblems(root) {
  const text = readText(root, "CHANGELOG.md");
  if (text === null) return ["CHANGELOG.md is missing"];
  const version = packageVersion(root);
  if (version === undefined) return [];
  const heading = `## [${version}]`;
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.startsWith(heading));
  if (start < 0) return [`CHANGELOG.md has no ${heading} section for the package version`];
  const end = lines.findIndex((line, index) => index > start && line.startsWith("## ["));
  const body = lines.slice(start + 1, end < 0 ? undefined : end);
  return body.some((line) => line.trim() !== "") ? [] : [`CHANGELOG.md has no text under ${heading}`];
}
