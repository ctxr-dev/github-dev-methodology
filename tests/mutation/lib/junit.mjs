const ENTITIES = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
const SOURCE_NAME = /\.[cm]?js$/;
const TEST_START = /<testcase\b((?:[^>"]|"[^"]*")*)>/g;
const FAILURE_ELEMENT = /<(?:failure|error)\b((?:[^>"]|"[^"]*")*)>([\s\S]*?)<\/(?:failure|error)>/;
const ATTRIBUTE = /([A-Za-z_:][\w:.-]*)="([^"]*)"/g;
const ASSERTION_CAUSE = /\n {2}cause: AssertionError \[ERR_ASSERTION\]/;
const CHILD_END = /exitCode: (null|\d+), signal: (null|'[A-Z0-9]+')/;
const TIMEOUT_TYPE = "testTimeoutFailure";
const ROOT_SUITE = "test";
const NO_FAILURE = Object.freeze({ type: "", text: "" });

const decode = (text) => text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(lt|gt|amp|quot|apos));/gi, (whole, decimal, hex, name) => {
  if (name !== undefined) return ENTITIES[name.toLowerCase()];
  return String.fromCodePoint(decimal !== undefined ? Number(decimal) : Number.parseInt(hex, 16));
});

function attributesOf(text) {
  const found = {};
  for (const [, key, value] of text.matchAll(ATTRIBUTE)) found[key] = decode(value);
  return found;
}

function bodyAfter(xml, start) {
  const end = xml.indexOf("</testcase>", start);
  return end === -1 ? xml.slice(start) : xml.slice(start, end);
}

function messageOf(attributes, body) {
  if (attributes.failure !== undefined) return attributes.failure;
  const element = /<(?:failure|error)\b((?:[^>"]|"[^"]*")*)>/.exec(body);
  return element === null ? "" : (attributesOf(element[1]).message ?? "");
}

function endOf(text) {
  const found = CHILD_END.exec(text);
  return found === null ? null : { exitCode: found[1] === "null" ? null : Number(found[1]), signal: found[2] === "null" ? null : found[2].slice(1, -1) };
}

function failureOf(body) {
  const element = FAILURE_ELEMENT.exec(body);
  return element === null ? NO_FAILURE : { type: attributesOf(element[1]).type ?? "", text: decode(element[2]) };
}

const isFileLevel = (entry) => entry.file !== "" && SOURCE_NAME.test(entry.name) && entry.file.endsWith(entry.name);

const labelOf = (entry) => (entry.classname === ROOT_SUITE ? entry.name : `${entry.classname} > ${entry.name}`);

export function parseJunit(xml) {
  const cases = [];
  for (const match of String(xml).matchAll(TEST_START)) {
    const selfClosed = match[1].endsWith("/");
    const attributes = attributesOf(selfClosed ? match[1].slice(0, -1) : match[1]);
    const body = selfClosed ? "" : bodyAfter(xml, match.index + match[0].length);
    const failed = attributes.failure !== undefined || /<(?:failure|error)\b/.test(body);
    const entry = {
      name: attributes.name ?? "",
      classname: attributes.classname ?? ROOT_SUITE,
      file: attributes.file ?? "",
      failed,
      skipped: /<skipped\b/.test(body),
      message: failed ? messageOf(attributes, body) : "",
    };
    const failure = failed ? failureOf(body) : NO_FAILURE;
    cases.push({ ...entry, fileLevel: isFileLevel(entry), label: labelOf(entry), assertion: ASSERTION_CAUSE.test(failure.text), timeout: failure.type === TIMEOUT_TYPE, ended: endOf(failure.text) });
  }
  return cases;
}

export const crashedFiles = (cases) => cases.filter((entry) => entry.failed && entry.fileLevel).map((entry) => entry.file);

export const failingTests = (cases) => cases
  .filter((entry) => entry.failed && !entry.fileLevel)
  .map((entry) => ({ label: entry.label, name: entry.name, file: entry.file, message: entry.message }));

export function executedByFile(cases) {
  const executed = new Map();
  for (const entry of cases) {
    if (entry.fileLevel || entry.skipped || entry.file === "") continue;
    executed.set(entry.file, (executed.get(entry.file) ?? 0) + 1);
  }
  return executed;
}
