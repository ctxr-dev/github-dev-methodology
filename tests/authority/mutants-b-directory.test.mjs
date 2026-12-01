import { test } from "node:test";
import { protectedProbes, runMutants } from "./lib/mutants-b-kit.mjs";

const CDPATH_SET = { facts: { env: { CDPATH: "/h/.config" } } };
const DIRS = "protected-dirs.mjs";

const GROUPS = {
  M130: [
    ...protectedProbes("ask", ["cd ..", "cd $X", "cd -", "popd", "popd +1", "cd", "pushd ..", "pushd", "pushd +1", "cd ~"], undefined, "directory-change"),
    ...protectedProbes("allow", ["cd src", "cd ./src", "pushd src", "cd /h/work/repo/src"]),
  ],
  M131: [
    ...protectedProbes("ask", ["env -C ~/work tee ../.calmer/config.json", "env --chdir=/tmp ls", "sudo -D ~/work ls", "env -C/tmp ls"], undefined, "directory-change"),
    ...protectedProbes("allow", ["env -C src make", "env --chdir=src make"]),
  ],
  M143: [
    ...protectedProbes("ask", ["cd fish", "pushd fish"], CDPATH_SET, "directory-change"),
    ...protectedProbes("ask", ["CDPATH=~/.config cd fish"], undefined, "directory-change"),
    ...protectedProbes("allow", ["cd src", "pushd src", "cd ./src"]),
    ...protectedProbes("allow", ["cd ./src", "pushd ./src", "cd /h/work/repo/src"], CDPATH_SET),
  ],
  M144: protectedProbes("ask", ["builtin cd ..", "builtin pushd ..", "command builtin cd .."], undefined, "directory-change"),
  M155: [
    ...protectedProbes("ask", ["cd src tests", "pushd a b"], undefined, "directory-change"),
    ...protectedProbes("allow", ["cd -- src", "cd -- -P", "cd -P src", "cd -L src", "pushd -n src"]),
  ],
};

const MUTANTS = [
  ["M130", "a cd, pushd or popd segment is not judged", { file: DIRS, from: 'new Set(["cd", "pushd", "popd"])', to: "new Set([])" }],
  ["M130", "a popd with a stack index passes", { file: DIRS, from: 'if (name === "popd") return true;', to: "" }],
  ["M130", "a target below the working directory asks", { file: DIRS, from: "startsWithComponents(alternative.components, kit.cwdComponents)", to: "false" }],
  ["M130", "a target outside the working directory passes", { file: DIRS, from: "startsWithComponents(alternative.components, kit.cwdComponents)", to: "true" }],
  ["M130", "a target that the resolver cannot resolve passes", { file: DIRS, from: 'return target.kind === "path" && target.alternatives', to: 'return target.kind !== "path" || target.alternatives' }],
  ["M130", "a bare cd passes", { file: DIRS, from: "if (operands.length === 0 || operands.length > 1) return true;", to: "if (operands.length > 1) return true;" }],
  ["M130", "a dash operand passes", { file: DIRS, from: 'operand.value === "-" || (name === "pushd" && STACK_INDEX.test(operand.value))', to: 'false' }],
  ["M131", "the working-directory option of a wrapper is not read", { file: DIRS, from: "const wrapped = view.eff.dirs.some((dir) => !staysBelow(wrapperTarget(dir), kit));", to: "const wrapped = false;" }],
  ["M131", "a wrapper directory below the working directory asks", { file: DIRS, from: "const wrapped = view.eff.dirs.some((dir) => !staysBelow(wrapperTarget(dir), kit));", to: "const wrapped = view.eff.dirs.length > 0;" }],
  ["M131", "the short env option is not a directory option", { file: "wrappers.mjs", from: 'dirShort: "C", dirLong: ["chdir"] },\n  command', to: 'dirLong: ["chdir"] },\n  command' }],
  ["M131", "the short sudo option is not a directory option", { file: "wrappers.mjs", from: 'dirShort: "D", dirLong: ["chdir"] },\n  xargs', to: 'dirLong: ["chdir"] },\n  xargs' }],
  ["M143", "a name that CDPATH is searched for passes", { file: DIRS, from: "if (isBareName(operand) && cdpathSet(view, kit)) return true;", to: "" }],
  ["M143", "the CDPATH of the hook is not read", { file: "protected-kit.mjs", from: "cdpath: text(facts.env.CDPATH),", to: "cdpath: false," }],
  ["M143", "the CDPATH in front of the verb is not read", { file: DIRS, from: 'kit.cdpath || view.eff.vars.some((variable) => variable.name === "CDPATH" && variable.value !== "")', to: "kit.cdpath" }],
  ["M143", "a name asks when no CDPATH is set", { file: DIRS, from: "const cdpathSet = (view, kit) => kit.cdpath ||", to: "const cdpathSet = (view, kit) => true ||" }],
  ["M143", "an explicit start asks while CDPATH is set", { file: DIRS, from: "const isBareName = (word) => !EXPLICIT_START.test(word.value) &&", to: "const isBareName = (word) => true ||" }],
  ["M144", "builtin is not unwrapped", [{ file: "protected-view.mjs", from: '"env", "command", "builtin", "exec"', to: '"env", "command", "exec"' }, { file: "wrappers.mjs", from: '[...Object.keys(SPECS), "eval", "launchctl"]', to: '[...Object.keys(SPECS).filter((name) => name !== "builtin"), "eval", "launchctl"]' }]],
  ["M155", "a cd with two operands passes", { file: DIRS, from: "if (operands.length === 0 || operands.length > 1) return true;", to: "if (operands.length === 0) return true;" }],
  ["M155", "an option of cd is an operand", { file: DIRS, from: 'else if (!ended && word.value.startsWith("-") && word.value.length > 1 && !STACK_INDEX.test(word.value)) continue;', to: "" }],
  ["M155", "a double dash is not read as the end of the options", { file: DIRS, from: 'if (!ended && word.value === "--") ended = true;', to: 'if (!ended && word.value === "--") ended = false;' }],
];

runMutants(test, GROUPS, MUTANTS);
