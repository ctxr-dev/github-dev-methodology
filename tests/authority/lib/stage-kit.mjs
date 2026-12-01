import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SKILL = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "plugins", "calmer", "skills", "calmer");

export function stageAuthority(edits) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "authority-stage-")));
  const folder = join(root, "calmer", "scripts", "core", "authority");
  cpSync(SKILL, join(root, "calmer"), { recursive: true });
  for (const { file, from, to } of edits) {
    const text = readFileSync(join(folder, file), "utf8");
    const count = text.split(from).length - 1;
    if (count !== 1) throw new Error(`${file}: the text to mutate occurs ${count} times: ${from}`);
    writeFileSync(join(folder, file), text.replace(from, () => to));
  }
  return {
    load: (name) => import(pathToFileURL(join(folder, name)).href),
    remove: () => rmSync(root, { recursive: true, force: true }),
  };
}
