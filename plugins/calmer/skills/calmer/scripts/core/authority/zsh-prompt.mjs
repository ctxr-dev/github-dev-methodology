const PRINT_PROMPT_FLAG = /^-[A-Za-z]*P/;
const EXPANDS = /[$`]/;

export function printExpandsPrompt(name, args) {
  if (name !== "print") return false;
  const end = args.findIndex((word) => word.value === "--");
  const flags = end < 0 ? args : args.slice(0, end);
  return flags.some((word) => PRINT_PROMPT_FLAG.test(word.value)) && args.some((word) => EXPANDS.test(word.raw));
}
