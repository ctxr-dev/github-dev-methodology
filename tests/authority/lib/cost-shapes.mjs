import { isDeepStrictEqual } from "node:util";

const PUSH = "git push origin feat/z";

export const refused = (answer) => answer.d !== "allow";
export const allowed = (answer) => isDeepStrictEqual(answer, { d: "allow" });

const repeated = (unit, size, head = "", tail = "") => `${head}${unit.repeat(Math.max(1, Math.floor((size - head.length - tail.length) / unit.length)))}${tail}`;

const braces = (size) => {
  const depth = Math.floor((size - 1) / 2);
  return `${"{".repeat(depth)}x${"}".repeat(depth)}`;
};

const shape = (make, expected, metered = false) => ({ make, expected, metered });

export const COST_SHAPES = {
  "a run of evaluating glob qualifiers": shape((n) => repeated("*(e:x:) ", n, "echo "), refused, true),
  "a run of evaluating glob qualifiers before a push": shape((n) => repeated("*(e:x:) ", n, "echo ", `; ${PUSH}`), refused, true),
  "a run of joined evaluating glob qualifiers": shape((n) => repeated("(e:x:)", n, "echo *"), allowed, true),
  "a run of gh flags": shape((n) => repeated("-f a=b ", n, "gh api ", "x"), refused),
  "a run of case commands": shape((n) => repeated("case x in a) :;; esac;", n), allowed),
  "a run of case arms": shape((n) => repeated("a) :;; ", n, "case x in ", "esac"), allowed),
  "a run of aliases that hold a push": shape((n) => repeated("alias a='git push';", n), refused),
  "a run of traps that hold a push": shape((n) => repeated("trap 'git push' EXIT;", n), refused),
  "a run of traps": shape((n) => repeated("trap 'x' EXIT;", n), allowed),
  "a nest of braces": shape(braces, refused),
};

export const GH_FLAGS = COST_SHAPES["a run of gh flags"];
export const QUALIFIERS = COST_SHAPES["a run of evaluating glob qualifiers"];
