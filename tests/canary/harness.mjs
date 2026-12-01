import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createOutput } from "../../plugins/calmer/skills/calmer/scripts/core/output.mjs";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const COMMANDS_DIR = join(ROOT, "plugins", "calmer", "skills", "calmer", "scripts", "commands");
export const CANARY_EXEMPT = Object.freeze(["validate-release"]);

export async function discoverCommands(dir = COMMANDS_DIR) {
  const commands = [];
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    if (!item.isFile() || !item.name.endsWith(".mjs")) continue;
    const loaded = await import(pathToFileURL(join(dir, item.name)).href);
    commands.push({ name: item.name.slice(0, -".mjs".length), meta: loaded.meta, run: loaded.run });
  }
  return commands;
}

export const withoutFixture = (commands, exempt = CANARY_EXEMPT) =>
  commands.filter((command) => !exempt.includes(command.name) && command.meta?.canary === undefined).map((command) => command.name);

export const staleExemptions = (commands, exempt = CANARY_EXEMPT) =>
  exempt.filter((name) => {
    const command = commands.find((item) => item.name === name);
    return command === undefined || command.meta?.canary !== undefined;
  });

export function capture(masker) {
  const written = { out: [], err: [] };
  const output = createOutput({ out: (text) => written.out.push(text), err: (text) => written.err.push(text), masker });
  return { output, written, all: () => [...written.out, ...written.err].join("") };
}

export async function runCanary(command, masker) {
  const { output, all } = capture(masker);
  await command.run(command.meta.canary.args ?? [], { output });
  return all();
}
