const LITERAL = String.raw`(?:'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")`;
const RUN = new RegExp(`${LITERAL}(?:\\s*,\\s*(?:[\\[({]\\s*)*(?:\\w+\\s*:\\s*)?(?:[\\[({]\\s*)*${LITERAL})+`, "g");
const ITEM = new RegExp(LITERAL, "g");

export const joinedLiterals = (text) => [...text.matchAll(RUN)].map((run) => [...run[0].matchAll(ITEM)].map((item) => item[0].slice(1, -1)).join(" "));

export const spellings = (text) => [text, ...joinedLiterals(text)];
