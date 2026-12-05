const NUMERIC = new Set(["askTextMax", "askLinesMax"]);

export function parseTable(markdown, heading) {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => line.trim() === `## ${heading}`);
  if (start < 0) throw new Error(`the exit table has no "${heading}" section`);
  const rows = [];
  let header = null;
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith("## ")) break;
    if (!line.startsWith("|")) {
      if (header !== null && rows.length > 0) break;
      continue;
    }
    const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
    if (header === null) header = cells;
    else if (!cells.every((cell) => /^-+$/.test(cell))) rows.push(Object.fromEntries(header.map((name, at) => [name, cells[at]])));
  }
  return rows;
}

function convert(key, text) {
  if (text === "none") return null;
  if (text === "true" || text === "false") return text === "true";
  if (NUMERIC.has(key)) return Number(text);
  return text;
}

const MASK_FLAG = { yes: true, no: false };

export function tableFacts(markdown) {
  const facts = {};
  for (const row of parseTable(markdown, "One row per client")) {
    const { client, failedCallMask, ...rest } = row;
    facts[client] = { ...Object.fromEntries(Object.entries(rest).map(([key, text]) => [key, convert(key, text)])), failedCallMask: MASK_FLAG[failedCallMask] };
  }
  for (const row of parseTable(markdown, "Adapter facts")) {
    facts[row.client] = { ...facts[row.client], shellKeepsCwd: convert("shellKeepsCwd", row.shellKeepsCwd), payloadCwdFollows: convert("payloadCwdFollows", row.payloadCwdFollows) };
  }
  return facts;
}

export function compareFacts(actual, markdown) {
  const expected = tableFacts(markdown);
  const problems = [];
  for (const [client, row] of Object.entries(expected)) {
    const have = actual[client];
    if (have === undefined) {
      problems.push(`${client}: no adapter facts are frozen for this client`);
      continue;
    }
    for (const [key, value] of Object.entries(row)) {
      if (!(key in have)) problems.push(`${client}: ${key} is missing from the adapter but the signed exit table says ${JSON.stringify(value)}`);
      else if (have[key] !== value) problems.push(`${client}: ${key} is ${JSON.stringify(have[key])} but the signed exit table says ${JSON.stringify(value)}`);
    }
  }
  for (const client of Object.keys(actual)) if (!(client in expected)) problems.push(`${client}: frozen here but absent from the signed exit table`);
  return problems.sort();
}
