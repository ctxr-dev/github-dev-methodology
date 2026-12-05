import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { GateError } from "./errors.mjs";

const MAX_BUFFER = 64 * 1024 * 1024;
const PATTERN = /[*?[\]{}!]/;

const firstLine = (text) => String(text ?? "").split("\n").find((line) => line.trim() !== "")?.trim() ?? "";

function runChecked(command, args, options) {
  const result = spawnSync(command, args, { encoding: "utf8", maxBuffer: MAX_BUFFER, ...options });
  if (result.error) throw new GateError(`${command} could not run: ${result.error.message}`);
  if (result.status !== 0) throw new GateError(`${command} ${args.slice(0, 2).join(" ")} failed with exit ${result.status}: ${firstLine(result.stderr)}`);
  return result.stdout;
}

function filesUnder(folder) {
  const found = [];
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    const full = join(entry.parentPath, entry.name);
    const path = relative(folder, full).split(sep).join("/");
    if (entry.isSymbolicLink()) throw new GateError(`${path} is a symlink, and a list of file digests cannot cover it`);
    if (entry.isFile()) found.push({ path, sha256: createHash("sha256").update(readFileSync(full)).digest("hex") });
  }
  return found.sort((left, right) => (left.path < right.path ? -1 : 1));
}

export function packRoot({ dir, env }) {
  const work = mkdtempSync(join(tmpdir(), "matrix-pack-"));
  const cleanup = () => rmSync(work, { recursive: true, force: true });
  try {
    const packed = JSON.parse(runChecked("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", work], { cwd: dir, env }));
    const tarball = join(work, packed[0].filename);
    const unpacked = join(work, "unpacked");
    mkdirSync(unpacked);
    runChecked("tar", ["-xzf", tarball, "-C", unpacked], {});
    const folder = join(unpacked, "package");
    if (!existsSync(folder)) throw new GateError(`${packed[0].filename} holds no package folder, so npm did not pack it`);
    return { work, tarball, folder, files: filesUnder(folder), cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}

function shippedPaths(dir) {
  const { files } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  if (!Array.isArray(files) || files.length === 0) throw new GateError("package.json has no files list, so the packed copy cannot tell which paths the tarball replaces");
  const paths = files.map((entry) => String(entry).replace(/^\.\//, "").replace(/\/+$/, ""));
  const pattern = paths.find((path) => PATTERN.test(path));
  if (pattern !== undefined) throw new GateError(`the files entry ${pattern} is a pattern, and the packed copy replaces whole paths only`);
  return paths;
}

export function packedTree({ dir, env, pack = packRoot }) {
  const paths = shippedPaths(dir);
  const packed = pack({ dir, env });
  try {
    const tree = join(packed.work, "tree");
    cpSync(dir, tree, { recursive: true });
    for (const path of paths) {
      rmSync(join(tree, path), { recursive: true, force: true });
      if (existsSync(join(packed.folder, path))) cpSync(join(packed.folder, path), join(tree, path), { recursive: true });
    }
    for (const item of readdirSync(packed.folder, { withFileTypes: true })) {
      if (item.isFile()) cpSync(join(packed.folder, item.name), join(tree, item.name), { force: true });
    }
    return { tree, files: packed.files, cleanup: packed.cleanup };
  } catch (error) {
    packed.cleanup();
    throw error;
  }
}
