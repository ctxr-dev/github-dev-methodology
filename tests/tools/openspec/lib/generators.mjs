import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { DataError } from "./data-error.mjs";
import { normalizePrefix } from "./path-prefix.mjs";

const GENERATORS = "tests/tools/gen";
const RUNNER = "cli.mjs";

async function outputsOf(file) {
  const loaded = await import(pathToFileURL(file).href);
  if (!Array.isArray(loaded.outputs)) throw new Error("exports no outputs array of paths");
  return loaded.outputs.map((output) => normalizePrefix(output));
}

export async function loadGeneratedOutputs(root) {
  const dir = join(root, GENERATORS);
  const outputs = new Map();
  if (!existsSync(dir)) return outputs;
  const problems = [];
  const files = readdirSync(dir).filter((name) => name.endsWith(".mjs") && name !== RUNNER).sort();
  for (const name of files) {
    const generator = `${GENERATORS}/${name}`;
    try {
      for (const output of await outputsOf(join(dir, name))) {
        const first = outputs.get(output);
        if (first) problems.push(`${output} is written by both ${first} and ${generator}`);
        else outputs.set(output, generator);
      }
    } catch (error) {
      problems.push(`${generator}: ${error.message}`);
    }
  }
  if (problems.length > 0) throw new DataError(problems);
  return outputs;
}
