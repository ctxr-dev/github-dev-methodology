const isRow = (line) => line.trim().startsWith("|");

export function replaceTable(readme, heading, tableLines) {
  const lines = readme.split("\n");
  const at = lines.findIndex((line) => /^#{1,6}\s/.test(line) && line.replace(/^#{1,6}\s+/, "").trim() === heading);
  if (at === -1) throw new Error(`the README has no section "${heading}"`);
  const start = lines.findIndex((line, index) => index > at && isRow(line));
  const nextHeading = lines.findIndex((line, index) => index > at && /^#{1,6}\s/.test(line));
  if (start === -1 || (nextHeading !== -1 && start > nextHeading)) throw new Error(`the section "${heading}" holds no table`);
  let end = start;
  while (end < lines.length && isRow(lines[end])) end += 1;
  return [...lines.slice(0, start), ...tableLines, ...lines.slice(end)].join("\n");
}
