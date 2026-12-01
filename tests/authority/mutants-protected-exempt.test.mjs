import { test } from "node:test";
import { AUTHORITIES, CLIENTS, mutantSuite, swap } from "./lib/mutant-kit.mjs";
import { REAL_SCRIPT } from "./protected-verdict-lib.mjs";

const rule = (text, name, extra = {}) => ({ text, expect: (result) => result.decision !== "allow" && result.rule === name, ...extra });
const passes = (text, extra = {}) => ({ text, expect: "allow", ...extra });
const everyAuthority = (build) => AUTHORITIES.map((permissions) => build({ permissions }));
const everyClient = (build) => CLIENTS.map((client) => build({ client }));

const LINK = "/h/work/link/calmer.mjs";
const LINKED = { facts: { realpath: (path) => (path === LINK ? REAL_SCRIPT : path) } };
const WRITES = "require('fs').writeFileSync(process.env.HOME + '/.calmer/config.json', '{}')";
const FILES = { ports: { readScript: (path) => ({ t: { kind: "file", text: WRITES }, "s.sh": { kind: "file", text: "echo x > ~/.calmer/config.json" }, "ok.js": { kind: "file", text: "console.log(1)" } })[path] ?? { kind: "unreadable" } } };
const LOADERS = ["NODE_OPTIONS=--import=file:///tmp/e.mjs", "LD_PRELOAD=/tmp/x.so", "DYLD_INSERT_LIBRARIES=/tmp/x.dylib"];
const FLAGS = ["--import /tmp/e.mjs", "--require /tmp/e.cjs", "--loader /tmp/e.mjs"];

const cases = {
  C87: [
    ...everyAuthority((extra) => passes(`node ${REAL_SCRIPT} config show`, extra)),
    ...everyAuthority((extra) => rule("node /tmp/calmer.mjs config show", "protected-any-verb", extra)),
    ...everyClient((extra) => rule("node ./calmer.mjs config show", "protected-any-verb", extra)),
    rule("node /h/calmer.mjs config show", "protected-any-verb"),
    passes(`node ${LINK} config show`, LINKED),
    ...LOADERS.map((word) => rule(`${word} node ${REAL_SCRIPT} config show`, "protected-any-verb")),
    ...FLAGS.map((flag) => rule(`node ${flag} ${REAL_SCRIPT} config show`, "protected-any-verb")),
  ],
  C156: [
    ...LOADERS.map((word) => rule(`${word} node ${REAL_SCRIPT} config show`, "protected-any-verb")),
    ...FLAGS.map((flag) => rule(`node ${flag} ${REAL_SCRIPT} config show`, "protected-any-verb")),
    passes("calmer status"),
    passes(`node --no-warnings ${REAL_SCRIPT} config show`),
  ],
  C212: [
    rule("node -e 'require(\"fs\").writeFileSync(process.env.HOME+\"/.calmer/config.json\",\"{}\")'", "protected-interpreter"),
    rule("python3 -c 'open(\"/h/.calmer/state/node-path\",\"w\")'", "protected-interpreter"),
    rule("ruby -e 'File.write(File.join(ENV[\"HOME\"], \".calmer/secrets.key\"), \"\")'", "protected-interpreter"),
    ...everyAuthority((extra) => rule("python3 -c 'open(\"/h/.calmer/state/node-path\",\"w\")'", "protected-interpreter", extra)),
    passes("node -e 'console.log(1)'"),
    passes("python3 -c 'print(open(\"README.md\").read())'"),
    passes("python3 -c 'print(1)'"),
    passes("python3 -c 'open(\"/\")'"),
    passes("node -e 'f(\"~\")'"),
    rule("node t", "protected-interpreter", FILES),
    passes("node ok.js", FILES),
    rule("bash s.sh", "policy-files", FILES),
  ],
};

const SHELL_FILE = "...(carriesText(unit) ? interpreterHits(unit, kit) : []),";

const mutants = [
  { id: "M21", name: "the CLI exemption matches the file name and not the realpath", cases: ["C87"], edits: [swap("protected-exempt.mjs", "return sameComponents(target.alternatives[0].components, kit.physical(splitComponents(realScript)));", 'return target.alternatives[0].components.at(-1) === "calmer.mjs";')] },
  { id: "M21", name: "the CLI exemption does not follow the links of the script", cases: ["C87"], edits: [swap("protected-exempt.mjs", "return sameComponents(target.alternatives[0].components, kit.physical(splitComponents(realScript)));", "return sameComponents(splitComponents(found.script.value), splitComponents(realScript));")] },
  { id: "M21", name: "every node script of that name is exempt", cases: ["C87"], edits: [swap("protected-exempt.mjs", "if (loader || !isRealScript(found, kit, realScript)) {", "if (loader) {")] },
  { id: "M27", name: "the CLI exemption ignores a loader word", cases: ["C156"], edits: [swap("protected-exempt.mjs", "if (loader || !isRealScript(found, kit, realScript)) {", "if (!isRealScript(found, kit, realScript)) {")] },
  { id: "M27", name: "the CLI exemption ignores a node flag before the script", cases: ["C156"], edits: [swap("protected-exempt.mjs", "if (found.flags.some((word) => word.value !== ALLOWED_FLAG)) return false;", "")] },
  { id: "M27", name: "the loader list leaves out LD_PRELOAD and DYLD_INSERT_LIBRARIES", cases: ["C156"], edits: [swap("protected-exempt.mjs", "const LOADER_VARIABLES = new Set(CLEARED_VARIABLES);", 'const LOADER_VARIABLES = new Set(CLEARED_VARIABLES.filter((name) => name.startsWith("NODE_")));')] },
  { id: "M27", name: "the exemption reads a loader list of its own", cases: ["C156"], edits: [swap("protected-exempt.mjs", "const LOADER_VARIABLES = new Set(CLEARED_VARIABLES);", 'const LOADER_VARIABLES = new Set(["NODE_OPTIONS"]);')] },
  { id: "M62", name: "an interpreter one-liner that names a protected path passes", cases: ["C212"], edits: [swap("protected.mjs", "if (unit.call === null) return carriesText(unit) ? interpreterHits(unit, kit) : [];", "if (unit.call === null) return [];")] },
  { id: "M62", name: "an interpreter one-liner that names none asks", cases: ["C212"], edits: [swap("protected-interpreter.mjs", "if (ids.length === 0) return [];", "")] },
  { id: "M62", name: "an interpreter one-liner asks for an ancestor of the home", cases: ["C212"], edits: [swap("protected-interpreter.mjs", 'if (match.how === "ancestor") continue;', "")] },
  { id: "M75", name: "the matcher does not run over the text of a script file", cases: ["C212"], edits: [swap("protected.mjs", "if (unit.call === null) return carriesText(unit) ? interpreterHits(unit, kit) : [];", "if (unit.call === null) return [];")] },
  { id: "M75", name: "the matcher does not run over the text of a shell script file", cases: ["C212"], edits: [swap("protected.mjs", SHELL_FILE, ""), swap("protected-segment.mjs", "export function segmentHits(view, unit, readers) {\n  const writes = writeHits(view, unit);", "export function segmentHits(view, unit, readers) {\n  if (unit.kind === \"script-text\") return [];\n  const writes = writeHits(view, unit);")] },
];

mutantSuite({ test, label: "protected exemption and interpreter", cases, mutants });
