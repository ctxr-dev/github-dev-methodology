import { EXIT } from "../output.mjs";
import { ConfigError } from "./layers.mjs";

export const usageResult = (...lines) => ({ exit: EXIT.usage, lines });

export function failureResult(error) {
  if (error instanceof ConfigError) return { exit: error.kind === "usage" ? EXIT.usage : error.kind === "conflict" ? EXIT.conflict : EXIT.error, lines: [error.message] };
  if (error?.name === "ExecRefused") return { exit: EXIT.error, lines: [error.message] };
  if (Number.isInteger(error?.exitCode)) return { exit: error.exitCode, lines: [error.message] };
  throw error;
}
