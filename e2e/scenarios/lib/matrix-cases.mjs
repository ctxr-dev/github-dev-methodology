import { readFileSync } from "node:fs";

const CASES = JSON.parse(readFileSync(new URL("./matrix-cases.json", import.meta.url), "utf8"));

export const LAST_OF_PART = Object.freeze({ C: 85, D: 155, E: 241 });

export function partOf(id) {
  const number = Number(/^C(\d+)$/.exec(id)?.[1]);
  if (!(number >= 1 && number <= LAST_OF_PART.E)) throw new Error(`the hand-written case ${id} is not in the series C1 to C${LAST_OF_PART.E}`);
  return number <= LAST_OF_PART.C ? "C" : number <= LAST_OF_PART.D ? "D" : "E";
}

export const expectedDecision = (base, askDecision) => (base === "pass" ? "allow" : base === "ask" ? askDecision : "deny");

export function handCases() {
  return CASES.flatMap(({ id, authority, base, calls }) => calls.map((call) => ({ id, part: partOf(id), authority, base, call })));
}
