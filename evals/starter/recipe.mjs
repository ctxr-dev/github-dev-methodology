import { wireClient } from "../../e2e/clients/setup.mjs";

export const DEFAULT_MAX_COST_USD = "2";

const UNREACHABLE_BASE_URL = "http://127.0.0.1:9";
const PLACEHOLDER_PROMPT = "go";
const FAKE_ENDPOINT_ENV = Object.freeze(["ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL", "STUB_API_KEY", "HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY", "NO_PROXY"]);
const STUB_FILES = Object.freeze(["omp-agent/models.yml"]);

const swapAfter = (args, flag, value) => args.map((arg, at) => (args[at - 1] === flag ? value : arg));
const codexConfig = (model) => `model = "${model}"\ncheck_for_update_on_startup = false\n\n[features]\nhooks = true\n\n[analytics]\nenabled = false\n`;

const MODEL_FLAGS = Object.freeze({
  claude: (args, { model }) => [...args, "--model", model],
  codex: (args, { model }) => swapAfter(args, "-m", model),
  omp: (args, { model, maxCost }) => ["--max-cost", maxCost, ...swapAfter(args, "--model", model)],
});

function realFiles({ client, files, login, model }) {
  const kept = Object.fromEntries(Object.entries(files).filter(([name]) => !STUB_FILES.includes(name)));
  return { ...kept, ...(client === "codex" ? { "codex/config.toml": codexConfig(model) } : {}), ...login.files };
}

export function realRecipe({ client, model, prompt, home, project, plugin, shimDir, login, maxCost = DEFAULT_MAX_COST_USD, extraEnv = {} }) {
  const wired = wireClient({ client, home, project, baseUrl: UNREACHABLE_BASE_URL, plugin, shimDir });
  const env = { ...extraEnv, ...wired.env, ...login.env };
  for (const name of FAKE_ENDPOINT_ENV) delete env[name];
  const args = MODEL_FLAGS[client](wired.args.map((arg) => (arg === PLACEHOLDER_PROMPT ? prompt : arg)), { model, maxCost });
  return { ...wired, args, env, files: realFiles({ client, files: wired.files, login, model }) };
}
