export const BODY_CAP = 64 * 1024;
export const TOO_LONG = "the issue body is longer than 64 KB, so it was not read: shorten it";

const HEADING_MAX = 200;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const BLANK_MARKER = /^_no response_$/i;
const SCENARIO = /^scenario:/i;

function headingOf(line) {
  let start = 0;
  while (start < 3 && line[start] === " ") start += 1;
  let level = 0;
  while (line[start + level] === "#") level += 1;
  if (level === 0 || level > 6) return null;
  const after = line[start + level];
  if (after !== undefined && after !== " " && after !== "\t") return null;
  const raw = line.slice(start + level, start + level + HEADING_MAX + 64).trim().replace(/[ \t]+#+[ \t]*$/, "");
  return { level, title: raw.slice(0, HEADING_MAX) };
}

const newSection = ({ level, title }) => ({ level, title, key: title.toLowerCase(), lines: [], code: [], scenarios: [] });

export function parseBody(body) {
  const text = String(body ?? "");
  if (Buffer.byteLength(text) > BODY_CAP) return { tooLong: true, sections: [] };
  const sections = [];
  let section = null;
  let scenario = null;
  let fence = null;
  for (const raw of text.split("\n")) {
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    const mark = FENCE.exec(line)?.[1][0] ?? null;
    const holder = scenario ?? section;
    if (fence === null && mark !== null) {
      fence = mark;
      holder?.code.push(line);
    } else if (fence !== null) {
      if (mark === fence) fence = null;
      holder?.code.push(line);
    } else {
      const heading = headingOf(line);
      if (heading === null) holder?.lines.push(line);
      else if (SCENARIO.test(heading.title) && section?.key === "acceptance") {
        scenario = { title: heading.title.slice("scenario:".length).trim(), level: heading.level, lines: [], code: [] };
        section.scenarios.push(scenario);
      } else {
        scenario = null;
        section = newSection(heading);
        sections.push(section);
      }
    }
  }
  return { tooLong: false, sections };
}

export const sectionOf = (parsed, key) => parsed.sections.find((section) => section.key === key);

export const hasContent = (lines) => lines.some((line) => {
  const trimmed = line.trim();
  return trimmed !== "" && !BLANK_MARKER.test(trimmed);
});

export const bulletsOf = (lines) => lines.filter((line) => /^\s*[-*]\s+\S/.test(line));
