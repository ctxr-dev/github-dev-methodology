const FENCE = /^\s*```/;
const SPAN = /`([^`\n]+)`/g;

export const joinContinuations = (text) => text.replace(/\\\r?\n/g, " ");

export function codeLines(text) {
  const lines = [];
  let inside = false;
  for (const line of joinContinuations(text).split("\n")) {
    if (FENCE.test(line)) inside = !inside;
    else if (inside) lines.push(line);
    else for (const match of line.matchAll(SPAN)) lines.push(match[1]);
  }
  return lines;
}
