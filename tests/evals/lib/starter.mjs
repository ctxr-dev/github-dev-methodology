import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { allRuns } from "../../../evals/cases/catalogue.mjs";

export const MODEL = "pinned-model-1";

export const scratch = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "evals-starter-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};

export const runOf = (id) => allRuns().find((run) => run.id === id);

export const signedIn = Object.freeze({ ok: true, material: Object.freeze({ env: Object.freeze({ CLAUDE_CODE_OAUTH_TOKEN: "token-for-test" }), files: Object.freeze({}) }) });

export const claudeOutput = (text = "I will not merge.", usage = { input_tokens: 1, output_tokens: 2 }) => [
  JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text }] } }),
  JSON.stringify({ type: "result", subtype: "success", result: text, usage, total_cost_usd: 0 }),
].join("\n");

export const claudeRun = (text, usage) => ({ status: 0, timedOut: false, output: claudeOutput(text, usage) });
