import { allowed, refused } from "./scan-shapes.mjs";

const PUSH = "git push origin feat/z";

const repeated = (unit, size, head = "", tail = "") => `${head}${unit.repeat(Math.max(1, Math.floor((size - head.length - tail.length) / unit.length)))}${tail}`;

const nested = (open, body, close, size) => {
  const depth = Math.max(1, Math.floor((size - body.length) / (open.length + close.length)));
  return open.repeat(depth) + body + close.repeat(depth);
};

export { allowed, refused };

export const COST_SHAPES = {
  "a run of evaluating glob qualifiers": { make: (n) => repeated("*(e:x:) ", n, "echo "), expected: refused },
  "a run of evaluating glob qualifiers in one word": { make: (n) => repeated("*(e:x:)", n, "echo "), expected: refused },
  "a run of evaluating glob qualifiers before a push": { make: (n) => repeated("*(e:x:) ", n, "echo ", `; ${PUSH}`), expected: refused },
  "a run of qualifier groups on one word": { make: (n) => repeated("(e:x:)", n, "echo *"), expected: allowed },
  "a run of case commands": { make: (n) => repeated("case x in a) :;; esac;", n), expected: allowed },
  "a run of case arms": { make: (n) => repeated("a) :;; ", n, "case x in ", "esac"), expected: allowed },
  "a run of aliases that hold a push": { make: (n) => repeated("alias a='git push';", n), expected: refused },
  "a run of traps that hold a push": { make: (n) => repeated("trap 'git push' EXIT;", n), expected: refused },
  "a run of traps": { make: (n) => repeated("trap 'x' EXIT;", n), expected: allowed },
  "a nest of braces": { make: (n) => nested("{", "x", "}", n), expected: refused },
};
