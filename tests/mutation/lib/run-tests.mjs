import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { onCleanup } from "./cleanup.mjs";
import { childEnv } from "./env.mjs";
import { parseJunit } from "./junit.mjs";

const STDERR_REPORTER = fileURLToPath(new URL("./stderr-reporter.mjs", import.meta.url));

const OUTPUT_LIMIT = 64 * 1024;

function stopGroup(child) {
  try {
    process.kill(-child.pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}

export function runTests({ dir, files, env = process.env, timeoutMs }) {
  const work = mkdtempSync(join(tmpdir(), "mutation-report-"));
  const report = join(work, "report.xml");
  const stderrReport = join(work, "stderr.txt");
  const home = join(work, "home");
  mkdirSync(home);
  return new Promise((resolve) => {
    const args = ["--test", "--test-reporter=junit", `--test-reporter-destination=${report}`, `--test-reporter=${STDERR_REPORTER}`, `--test-reporter-destination=${stderrReport}`, ...files];
    const child = spawn(process.execPath, args, { cwd: dir, env: { ...childEnv(env), HOME: home }, stdio: ["ignore", "pipe", "pipe"], detached: true });
    let output = "";
    let timedOut = false;
    const keep = (chunk) => {
      output = (output + chunk).slice(-OUTPUT_LIMIT);
    };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    const timer = setTimeout(() => {
      timedOut = true;
      stopGroup(child);
    }, timeoutMs);
    const forget = onCleanup(() => {
      stopGroup(child);
      rmSync(work, { recursive: true, force: true });
    });
    const finish = (status, signal) => {
      clearTimeout(timer);
      forget();
      const hasReport = existsSync(report);
      const cases = hasReport ? parseJunit(readFileSync(report, "utf8")) : [];
      const stderr = existsSync(stderrReport) ? readFileSync(stderrReport, "utf8").slice(-OUTPUT_LIMIT) : "";
      rmSync(work, { recursive: true, force: true });
      resolve({ status, signal, timedOut, hasReport, cases, output, stderr });
    };
    child.on("error", (error) => {
      output += error.message;
      finish(null, null);
    });
    child.on("close", finish);
  });
}
