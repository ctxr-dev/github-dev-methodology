const SECTION_HEADER = /^##\s+(.+)$/;
const REQUIREMENT_HEADER = /^###\s*Requirement:\s*(.+)\s*$/i;
const SCENARIO_HEADER = /^####\s+(.*)$/;
const SCENARIO_END = /^#{1,4}\s/;
const DECISIONS_LINE = /^\s*\*\*Decisions\*\*:[ \t]*(.*?)\s*$/;
const REMOVED_BULLET = /^\s*[-*+]\s*`?###\s*Requirement:\s*(.+?)`?\s*$/;
const RENAME_LINE = /^\s*[-*+]?\s*(FROM|TO):\s*`?###\s*Requirement:\s*(.+?)`?\s*$/;
const CLOSING_HASHES = /[ \t]+#+[ \t]*$/;
const FENCE_OPEN = /^\s*(`{3,}|~{3,})/;
const FENCE_CLOSE = /^\s*(`{3,}|~{3,})\s*$/;

const SECTION_KINDS = new Map([
  ["added requirements", "added"],
  ["modified requirements", "modified"],
  ["removed requirements", "removed"],
  ["renamed requirements", "renamed"],
  ["requirements", "requirements"],
  ["purpose", "purpose"],
]);

export function fenceMask(lines) {
  const mask = new Array(lines.length).fill(false);
  let open = null;
  lines.forEach((line, index) => {
    if (!open) {
      const opening = FENCE_OPEN.exec(line);
      if (opening) {
        open = { char: opening[1][0], size: opening[1].length };
        mask[index] = true;
      }
      return;
    }
    mask[index] = true;
    const closing = FENCE_CLOSE.exec(line);
    if (closing && closing[1][0] === open.char && closing[1].length >= open.size) open = null;
  });
  return mask;
}

const sectionKind = (title) => SECTION_KINDS.get(title.trim().toLowerCase()) ?? "other";
const normalizeName = (raw) => raw.replace(CLOSING_HASHES, "").trim();
const scenarioName = (line) => normalizeName(line.replace(/^####\s+/, "")).replace(/^Scenario:\s*/i, "").trim();

export function splitLines(text) {
  return text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
}

export function parseSpecText(text) {
  const lines = splitLines(text);
  const fenced = fenceMask(lines);
  const headers = [];
  lines.forEach((line, index) => {
    const match = fenced[index] ? null : SECTION_HEADER.exec(line);
    if (match) headers.push({ title: match[1].trim(), titleIndex: index });
  });
  const sections = headers.map((header, n) => ({
    ...header,
    kind: sectionKind(header.title),
    start: header.titleIndex + 1,
    end: headers[n + 1]?.titleIndex ?? lines.length,
  }));
  return { lines, fenced, sections, preambleEnd: headers[0]?.titleIndex ?? lines.length };
}

function scenarioEnd(doc, headerIndex, limit) {
  for (let i = headerIndex + 1; i < limit; i++) {
    if (!doc.fenced[i] && SCENARIO_END.test(doc.lines[i])) return i;
  }
  return limit;
}

function buildBlock(doc, headerIndex, end) {
  const scenarioStarts = [];
  for (let i = headerIndex + 1; i < end; i++) {
    if (!doc.fenced[i] && SCENARIO_HEADER.test(doc.lines[i])) scenarioStarts.push(i);
  }
  return {
    name: normalizeName(REQUIREMENT_HEADER.exec(doc.lines[headerIndex])[1]),
    headerIndex,
    textEnd: scenarioStarts[0] ?? end,
    end,
    scenarios: scenarioStarts.map((start, n) => ({
      name: scenarioName(doc.lines[start]),
      headerIndex: start,
      end: scenarioEnd(doc, start, scenarioStarts[n + 1] ?? end),
    })),
  };
}

export function requirementBlocks(doc, section) {
  const starts = [];
  for (let i = section.start; i < section.end; i++) {
    if (!doc.fenced[i] && REQUIREMENT_HEADER.test(doc.lines[i])) starts.push(i);
  }
  return {
    leadEnd: starts[0] ?? section.end,
    blocks: starts.map((headerIndex, n) => buildBlock(doc, headerIndex, starts[n + 1] ?? section.end)),
  };
}

export function blocksOfKinds(doc, kinds) {
  return doc.sections
    .filter((section) => kinds.includes(section.kind))
    .flatMap((section) => requirementBlocks(doc, section).blocks.map((block) => ({ kind: section.kind, section, block })));
}

export function decisionLines(doc, block) {
  const found = [];
  for (let i = block.headerIndex + 1; i < block.textEnd; i++) {
    const match = doc.fenced[i] ? null : DECISIONS_LINE.exec(doc.lines[i]);
    if (match) found.push({ line: i + 1, ids: match[1].split(/[\s,;]+/).filter(Boolean) });
  }
  return found;
}

function removedEntries(doc, section) {
  const entries = [];
  for (let i = section.start; i < section.end; i++) {
    const match = doc.fenced[i] ? null : REQUIREMENT_HEADER.exec(doc.lines[i]) ?? REMOVED_BULLET.exec(doc.lines[i]);
    if (match) entries.push({ name: normalizeName(match[1]), line: i + 1, kind: "removed" });
  }
  return entries;
}

function renamedEntries(doc, section) {
  const entries = [];
  for (let i = section.start; i < section.end; i++) {
    const match = doc.fenced[i] ? null : RENAME_LINE.exec(doc.lines[i]);
    if (match) {
      entries.push({ name: normalizeName(match[2]), line: i + 1, kind: match[1] === "FROM" ? "renamed-from" : "renamed-to" });
    }
  }
  return entries;
}

export function requirementEntries(doc) {
  return doc.sections.flatMap((section) => {
    if (section.kind === "removed") return removedEntries(doc, section);
    if (section.kind === "renamed") return renamedEntries(doc, section);
    if (!["added", "modified", "requirements"].includes(section.kind)) return [];
    return requirementBlocks(doc, section).blocks
      .map((block) => ({ name: block.name, line: block.headerIndex + 1, kind: section.kind }));
  });
}

export function renameLine(line) {
  return RENAME_LINE.test(line);
}

export function removedBulletLine(line) {
  return REMOVED_BULLET.test(line);
}
