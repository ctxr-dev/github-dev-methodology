const HEADING = /^(#{1,6})\s+(.*\S)\s*$/;
const FENCE = /^\s*```/;

function headingsOf(text) {
  const found = [];
  let inside = false;
  text.split("\n").forEach((line, index) => {
    if (FENCE.test(line)) inside = !inside;
    const match = inside ? null : HEADING.exec(line);
    if (match !== null) found.push({ index, level: match[1].length, title: match[2] });
  });
  return found;
}

export const headingTitles = (text) => headingsOf(text).map((heading) => heading.title);

export function sectionOf(text, title) {
  const lines = text.split("\n");
  const headings = headingsOf(text);
  const at = headings.findIndex((heading) => heading.title === title);
  if (at === -1) return null;
  const next = headings.slice(at + 1).find((heading) => heading.level <= headings[at].level);
  return lines.slice(headings[at].index + 1, next === undefined ? lines.length : next.index).join("\n");
}

export function firstParagraph(section) {
  const paragraphs = section.split(/\n\s*\n/).map((part) => part.trim()).filter((part) => part !== "");
  return paragraphs[0] ?? "";
}

export const tableLines = (section) => section.split("\n").filter((line) => line.trim().startsWith("|")).map((line) => line.trim());

export const quotedSegments = (text) => [...text.matchAll(/"([^"]+)"/g)].map((match) => match[1]);

export const sentences = (text) => text.split(/(?<=[.!?])\s+|\n+/).map((part) => part.trim()).filter((part) => part !== "");
