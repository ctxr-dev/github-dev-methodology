import { posix } from "node:path";
import { SCRIPTS } from "./files.mjs";

const strip = (path) => path.slice(SCRIPTS.length + 1);

const FS_MODULE = String.raw`["'](?:node:)?fs["']`;
const FS_PROMISES = /["'](?:node:)?fs\/promises["']/;
const FS_DYNAMIC = new RegExp(String.raw`\bimport\s*\(\s*${FS_MODULE}`);
const FS_WHOLE = new RegExp(String.raw`\bimport\s+(?:\*\s+as\s+)?[A-Za-z_$][\w$]*\s*(?:,\s*\{[^}]*\})?\s*from\s*${FS_MODULE}`);
const FS_NAMED = new RegExp(String.raw`\bimport\s*\{([^}]*)\}\s*from\s*${FS_MODULE}`, "g");
const FS_READ_ONLY = new Set([
  "accessSync", "closeSync", "constants", "createReadStream", "existsSync", "fstatSync", "lstatSync", "opendirSync", "readFileSync", "readSync", "readdirSync",
  "readlinkSync", "readvSync", "realpathSync", "statSync", "statfsSync",
]);
const FS_CALLED_WRITER = new RegExp(String.raw`\b(?:${[
  "writeFileSync", "writeFile", "appendFileSync", "appendFile", "createWriteStream", "copyFileSync", "copyFile", "cpSync", "renameSync", "rename", "rmSync", "rmdirSync",
  "unlinkSync", "symlinkSync", "linkSync", "truncateSync", "ftruncateSync", "mkdirSync", "mkdtempSync", "writeSync", "writevSync", "chmodSync", "fchmodSync",
  "lchmodSync", "chownSync", "fchownSync", "lchownSync", "utimesSync", "futimesSync", "lutimesSync",
].join("|")})\s*\(`);
const FS_OPEN_NOT_FOR_READ = /\bopenSync\s*\((?!\s*(?:[^(),]|\([^()]*\))+,\s*["']r["']\s*\))/;

const specifiersOf = (source) => [...source.matchAll(FS_NAMED)].flatMap((match) => match[1].split(",").map((part) => part.trim().split(/\s+as\s+/)).filter(([name]) => name));
const staysReadOnly = ([name, local = name]) => FS_READ_ONLY.has(name) || (name === "openSync" && local === name);

const filesRule = {
  test: (source) => FS_CALLED_WRITER.test(source) || FS_OPEN_NOT_FOR_READ.test(source) || FS_PROMISES.test(source) || FS_WHOLE.test(source) || FS_DYNAMIC.test(source)
    || specifiersOf(source).some((specifier) => !staysReadOnly(specifier)),
};

export const RULES = Object.freeze([
  { id: "stdio", say: "touches stdout or stderr", test: /\bprocess\s*\.\s*std(?:out|err)\b|\bconsole\s*\./ },
  { id: "files", say: "reaches a file-writing function", test: filesRule },
  { id: "child", say: "spawns a process", test: /child_process/ },
  { id: "network", say: "reaches the network", test: /node:(?:https?|http2|net|tls|dgram|dns)\b|\b(?:from|import)\s*\(?\s*["'](?:https?|http2|net|tls|dgram|dns)(?:\/promises)?["']|\bfetch\s*\(|\bWebSocket\b|\bXMLHttpRequest\b/ },
  { id: "worker", say: "starts a worker thread", test: /worker_threads/ },
  { id: "inherit", say: "asks for an inherited stream", test: /["']inherit["']/ },
  { id: "evasion", say: "uses a hidden spelling", test: /\beval\s*\(|\bnew\s+Function\b|\bFunction\s*\(|\brequire\s*\(|\bcreateRequire\b|\bprocess\s*\[|\bglobalThis\b|\bprocess\s*\.\s*binding\b/ },
]);

export const SEAMS = Object.freeze([
  { match: (path) => path === "core/output.mjs", exempt: ["stdio", "files"] },
  { match: (path) => path === "core/fs-atomic.mjs", exempt: ["files"] },
  { match: (path) => path === "core/exec.mjs", exempt: ["child", "inherit"] },
  { match: (path) => path.startsWith("core/request/") || path === "providers/github/transport.mjs", exempt: ["network"] },
  { match: (path) => path === "core/secrets/engine.mjs", exempt: ["worker"] },
]);

export const COMPUTED_IMPORT_ALLOWED = Object.freeze(["calmer.mjs", "commands/validate-release.mjs", "core/doctor/discover.mjs"]);

function exemptFrom(path) {
  return SEAMS.filter((seam) => seam.match(path)).flatMap((seam) => seam.exempt);
}

export function sinkViolations(files, { hasComputedImport }) {
  const problems = [];
  for (const [fullPath, source] of files) {
    if (!fullPath.startsWith(`${SCRIPTS}/`)) continue;
    const path = strip(fullPath);
    const exempt = exemptFrom(path);
    for (const rule of RULES) {
      if (!exempt.includes(rule.id) && rule.test.test(source)) problems.push(`${fullPath} ${rule.say} outside its seam (${rule.id})`);
    }
    if (hasComputedImport(source) && !COMPUTED_IMPORT_ALLOWED.includes(path) && !path.startsWith("commands/validate-release/")) problems.push(`${fullPath} imports a module by a computed name (evasion)`);
  }
  return problems.sort();
}

export const KIND_METHODS = Object.freeze(["writeKind", "readKind", "removeKind", "createExclusive", "copyFileKind", "removeEmptyDirKind"]);
export const KIND_FORWARDERS = Object.freeze({ [`${SCRIPTS}/core/secrets/allow.mjs`]: Object.freeze(["kind"]) });

const KIND_CALL = new RegExp(String.raw`(?<!\bfunction\s+)\b(?:${KIND_METHODS.join("|")})\s*(?:\?\.\s*)?\(\s*([^,)]*)`, "g");
const LITERAL = /^(["'])([^"'\\]*)\1$/;
const NAME = /^[A-Za-z_$][\w$]*$/;

const constantOf = (source, name) => new RegExp(String.raw`\bconst\s+${name.replaceAll("$", "\\$")}\s*=\s*(["'])([^"'\\]*)\1\s*;`).exec(source)?.[2] ?? null;

function importedConstant(files, path, source, name) {
  for (const [, specifiers, from] of source.matchAll(/\bimport\s*\{([^}]*)\}\s*from\s*["'](\.[^"']*)["']/g)) {
    for (const specifier of specifiers.split(",")) {
      const [imported, local = imported] = specifier.trim().split(/\s+as\s+/);
      if (local === name) return constantOf(files.get(posix.join(posix.dirname(path), from)) ?? "", imported);
    }
  }
  return null;
}

function kindOf(files, path, source, argument) {
  const literal = LITERAL.exec(argument);
  if (literal) return literal[2];
  return NAME.test(argument) ? (constantOf(source, argument) ?? importedConstant(files, path, source, argument)) : null;
}

export function unresolvedKinds(files, kinds) {
  const problems = [];
  for (const [path, source] of files) {
    const forwarded = KIND_FORWARDERS[path] ?? [];
    for (const match of source.matchAll(KIND_CALL)) {
      const argument = match[1].trim().replace(/\s+/g, " ");
      const kind = kindOf(files, path, source, argument);
      if (kind === null && forwarded.includes(argument)) continue;
      if (kind === null) problems.push(`${path} passes a file kind that the sink test cannot resolve to a name (${argument})`);
      else if (!kinds.has(kind)) problems.push(`${path} uses the file kind "${kind}", which no sink file maps`);
    }
  }
  return problems.sort();
}
