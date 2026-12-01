import { SCRIPTS } from "./files.mjs";

const strip = (path) => path.slice(SCRIPTS.length + 1);

export const RULES = Object.freeze([
  { id: "stdio", say: "touches stdout or stderr", test: /\bprocess\s*\.\s*std(?:out|err)\b|\bconsole\s*\./ },
  { id: "files", say: "writes a file", test: /\b(?:writeFileSync|writeFile|appendFileSync|appendFile|createWriteStream|copyFileSync|copyFile|cpSync|renameSync|rename|rmSync|rmdirSync|unlinkSync|symlinkSync|truncateSync|mkdirSync|openSync|writeSync)\s*\(|node:fs\/promises/ },
  { id: "child", say: "spawns a process", test: /child_process/ },
  { id: "network", say: "reaches the network", test: /node:(?:https?|http2|net|tls|dgram|dns)\b|\bfetch\s*\(|\bWebSocket\b|\bXMLHttpRequest\b/ },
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

const KIND_CALL = /\b(?:writeKind|readKind|removeKind|displayKind)\(\s*["']([^"']+)["']/g;

export function unresolvedKinds(files, kinds) {
  const problems = [];
  for (const [path, source] of files) {
    for (const match of source.matchAll(KIND_CALL)) {
      if (!kinds.has(match[1])) problems.push(`${path} uses the file kind "${match[1]}", which no sink file maps`);
    }
  }
  return problems.sort();
}
