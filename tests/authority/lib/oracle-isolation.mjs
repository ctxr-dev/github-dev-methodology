import { posix } from "node:path";
import { specifiersOf } from "../../repo-rules/lib/imports.mjs";

const ORACLE_WORDS = /oracle\.json|expand\.mjs|tests\/authority|["']tests["']\s*,\s*["']authority["']/;
const POSTURE_MODULE = /(?:^|\/)posture(?:\.mjs)?$/;
const AUTHORITY_FOLDER = "/core/authority/";

export function isolationViolations(files) {
  const problems = [];
  for (const [path, source] of files) {
    if (ORACLE_WORDS.test(source)) problems.push(`${path} names the oracle or its expander`);
    for (const specifier of specifiersOf(source)) {
      if (!specifier.startsWith(".")) continue;
      const target = posix.join(posix.dirname(path), specifier);
      if (target === "tests" || target.startsWith("tests/") || target.startsWith("../")) problems.push(`${path} imports ${specifier}, which leaves the product tree for tests`);
    }
  }
  return problems.sort();
}

export function expanderViolations(source) {
  return specifiersOf(source).filter((specifier) => !specifier.startsWith("node:")).map((specifier) => `the expander imports ${specifier}, and it may import only node: modules`);
}

export function postureViolations(files) {
  const problems = [];
  for (const [path, source] of files) {
    if (!path.includes(AUTHORITY_FOLDER)) continue;
    for (const specifier of specifiersOf(source)) if (POSTURE_MODULE.test(specifier)) problems.push(`${path} imports ${specifier}, and the card name is for display only`);
  }
  return problems.sort();
}
