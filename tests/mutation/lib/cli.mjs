const FLAGS = { "--list": "list", "--only": "only", "--jobs": "jobs", "--timeout": "timeout", "--root": "root", "--table": "table", "--json": "json" };
const NEEDS_VALUE = new Set(["only", "jobs", "timeout", "root", "table", "json"]);
const LIMITS = { jobs: [1, 64], timeout: [1, 3600] };

function readNumber(name, text) {
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  const [low, high] = LIMITS[name];
  return value >= low && value <= high ? value : null;
}

function readValue(name, text) {
  if (name === "only") return text === "" ? null : text.split(",").filter(Boolean);
  if (name === "jobs" || name === "timeout") return readNumber(name, text);
  return text === "" ? null : text;
}

function splitFlag(token) {
  const equals = token.indexOf("=");
  return equals === -1 ? [token, undefined] : [token.slice(0, equals), token.slice(equals + 1)];
}

export function parseArgs(argv) {
  const options = { list: false, only: null, jobs: null, timeout: null, root: null, table: null, json: null };
  for (let index = 0; index < argv.length; index += 1) {
    const [flag, inline] = splitFlag(argv[index]);
    const name = FLAGS[flag];
    if (name === undefined) return null;
    if (!NEEDS_VALUE.has(name)) {
      if (inline !== undefined) return null;
      options[name] = true;
      continue;
    }
    const text = inline ?? argv[(index += 1)];
    const value = text === undefined ? null : readValue(name, text);
    if (value === null) return null;
    options[name] = value;
  }
  return options;
}

export function selectRows(rows, only) {
  if (only === null) return { rows, unknown: [] };
  const wanted = only.map((token) => token.toLowerCase());
  const matches = (row, token) => row.id.toLowerCase() === token || row.mutant.toLowerCase() === token;
  return {
    rows: rows.filter((row) => wanted.some((token) => matches(row, token))),
    unknown: only.filter((token) => !rows.some((row) => matches(row, token.toLowerCase()))),
  };
}
