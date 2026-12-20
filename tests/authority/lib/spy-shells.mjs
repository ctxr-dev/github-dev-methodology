import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PUSH } from "./residue-kit.mjs";

export const SHELLS = [
  ["bash 3.2", "/bin/bash"],
  ["bash 5.3", "/opt/homebrew/bin/bash"],
  ["zsh 5.9", "/bin/zsh"],
].filter(([, path]) => existsSync(path));

const NOHUP_STUB = '#!/bin/sh\nif [ "$1" = "--" ]; then shift; fi\nexec "$@"\n';

export const hasZsh = () => SHELLS.some(([label]) => label === "zsh 5.9");

export function pushRuns(shell, form, files = {}) {
  const root = mkdtempSync(join(tmpdir(), "source-write-"));
  const bin = join(root, "bin");
  const work = join(root, "work");
  const log = join(root, "log");
  mkdirSync(bin);
  mkdirSync(work);
  writeFileSync(join(bin, "git"), `#!/bin/sh\necho "git $*" >> "${log}"\n`);
  chmodSync(join(bin, "git"), 0o755);
  writeFileSync(join(bin, "nohup"), NOHUP_STUB);
  chmodSync(join(bin, "nohup"), 0o755);
  for (const [name, body] of Object.entries(files)) {
    mkdirSync(dirname(join(work, name)), { recursive: true });
    writeFileSync(join(work, name), body);
  }
  try {
    execFileSync(shell, ["-c", form], { cwd: work, env: { PATH: `${bin}:/usr/bin:/bin`, HOME: work }, stdio: "ignore", timeout: 10_000 });
  } catch (error) {
    if (typeof error.status !== "number") throw error;
  }
  const ran = existsSync(log) && readFileSync(log, "utf8").includes(PUSH.slice(4));
  rmSync(root, { recursive: true, force: true });
  return ran;
}
