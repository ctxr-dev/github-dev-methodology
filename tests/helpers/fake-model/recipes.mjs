import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";

export const CODEX_MIN_VERSION = "0.156.1";
const DEAD_PROXY = "http://127.0.0.1:9";

const quietEnv = (home, extra) => ({ PATH: process.env.PATH, HOME: home, TERM: "dumb", LANG: "en_US.UTF-8", ...extra });

export function claudeRecipe({ home, project, baseUrl, pluginDir = null, prompt = "go" }) {
  const args = ["-p", prompt, "--output-format", "stream-json", "--verbose", "--include-hook-events", "--allowedTools", "Bash"];
  if (pluginDir !== null) args.push("--plugin-dir", pluginDir);
  const env = quietEnv(home, { ANTHROPIC_API_KEY: "dummy", ANTHROPIC_BASE_URL: baseUrl, CLAUDE_CONFIG_DIR: join(home, "claude-config"), DISABLE_AUTOUPDATER: "1", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" });
  return { command: "claude", args, cwd: project, env, files: {} };
}

const ompModels = (baseUrl) => ["providers:", "  stub:", `    baseUrl: ${baseUrl}`, "    api: anthropic-messages", "    auth: apiKey", "    apiKey: dummy", "    models:", "    - id: stub-model", "      name: Stub model", ""].join("\n");

export function ompRecipe({ home, project, baseUrl, extension = null, prompt = "go" }) {
  const args = ["-p", "--mode", "json", "--no-session", "--model", "stub/stub-model"];
  if (extension !== null) args.push("-e", extension);
  args.push(prompt);
  return { command: "omp", args, cwd: project, env: quietEnv(home, { PI_CODING_AGENT_DIR: join(home, "omp-agent") }), files: { "omp-agent/models.yml": ompModels(baseUrl) } };
}

const codexConfig = (baseUrl) => ['model = "stub-model"', 'model_provider = "stub"', "check_for_update_on_startup = false", "", "[model_providers.stub]", 'name = "stub"', `base_url = "${baseUrl}/v1"`, 'wire_api = "responses"', 'env_key = "STUB_API_KEY"', "", "[analytics]", "enabled = false", ""].join("\n");

export function codexRecipe({ home, project, baseUrl, prompt = "go" }) {
  const args = ["exec", "--skip-git-repo-check", "--json", "-C", project, "-m", "gpt-5.5", "-c", "approval_policy=never", "-c", "sandbox_mode=danger-full-access", prompt];
  const env = quietEnv(home, { CODEX_HOME: join(home, "codex"), STUB_API_KEY: "dummy", HTTPS_PROXY: DEAD_PROXY, HTTP_PROXY: DEAD_PROXY, ALL_PROXY: DEAD_PROXY, NO_PROXY: "127.0.0.1,localhost" });
  return { command: "codex", args, cwd: project, env, files: { "codex/config.toml": codexConfig(baseUrl) } };
}

export function writeRecipeFiles(home, recipe) {
  const root = resolve(home);
  for (const [path, content] of Object.entries(recipe.files)) {
    const full = resolve(root, path);
    if (!full.startsWith(root + sep)) throw new Error(`${path} stays inside the home`);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
}

const numbers = (version) => version.split(".").map(Number);

function olderThan(version, minimum) {
  const [a, b] = [numbers(version), numbers(minimum)];
  for (let index = 0; index < b.length; index += 1) {
    if (a[index] !== b[index]) return a[index] < b[index];
  }
  return false;
}

export function codexVersionProblem(output) {
  const found = /(\d+\.\d+\.\d+)/.exec(String(output));
  if (found === null) return `the Codex version cannot be read from: ${String(output).trim()}`;
  if (!olderThan(found[1], CODEX_MIN_VERSION)) return null;
  return `Codex ${found[1]} is older than ${CODEX_MIN_VERSION}, and Codex 0.134 fired no PreToolUse hook`;
}
