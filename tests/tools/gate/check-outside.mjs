import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { guarded, runMain } from "./cli.mjs";
import { EXIT, GateError } from "./errors.mjs";
import { git, repoRoot, resolveCommit } from "./git.mjs";

const config = JSON.parse(readFileSync(new URL("./images.json", import.meta.url), "utf8"));
const PINNED = /@sha256:[0-9a-f]{64}$/;

export const containerScript = ({ testConcurrency }) =>
  `mkdir work && tar -x -f - -C work && cd work && node --test --test-concurrency=${testConcurrency} "tests/**/*.test.mjs"`;

export function imageRef(key = config.outside, images = config.images) {
  const ref = images[key];
  if (typeof ref !== "string" || !PINNED.test(ref)) throw new GateError(`image ${key} is not pinned by digest: a tag alone is refused`);
  return ref;
}

export function dockerArgs({ image, platform = config.platform, user = config.user, limits = config.limits, script = containerScript(limits) }) {
  return [
    "run", "-i", "--rm", "--platform", platform,
    "--network", "none", "--read-only",
    "--tmpfs", `/tmp:rw,exec,nosuid,size=${limits.tmpfs}`,
    "--pids-limit", String(limits.pids),
    "--memory", limits.memory, "--memory-swap", limits.memory,
    "--user", user, "-e", "HOME=/tmp", "-w", "/tmp",
    image, "sh", "-c", script,
  ];
}

async function execute(argv, io, { spawn = spawnSync } = {}) {
  if (argv.length > 0) {
    io.err("usage: npm run check:outside\n");
    return EXIT.usage;
  }
  const cwd = repoRoot(io.cwd);
  const archive = git(cwd, ["archive", "--format=tar", resolveCommit(cwd, "HEAD")], { encoding: "buffer" }).stdout;
  const result = spawn("docker", dockerArgs({ image: imageRef() }), { input: archive, stdio: ["pipe", "inherit", "inherit"] });
  if (result.error) throw new GateError(`docker could not run: ${result.error.message}`);
  return result.status ?? EXIT.failed;
}

export const main = (argv, io, deps) => guarded(io, () => execute(argv, io, deps));

await runMain(import.meta.url, main);
