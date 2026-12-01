import { readFileSync } from "node:fs";
import { join } from "node:path";
import { claudeRecipe, codexRecipe, ompRecipe } from "../../tests/helpers/fake-model/recipes.mjs";

const CODEX_FEATURES = "\n[features]\nhooks = true\n";

function codexWithHooks(recipe, plugin) {
  const hooks = readFileSync(join(plugin, "hooks", "codex-hooks.json"), "utf8").replaceAll("${PLUGIN_ROOT}", plugin);
  const config = recipe.files["codex/config.toml"];
  return { ...recipe, files: { ...recipe.files, "codex/hooks.json": hooks, "codex/config.toml": config.includes("[features]") ? config : `${config}${CODEX_FEATURES}` } };
}

const RECIPES = {
  claude: ({ home, project, baseUrl, plugin }) => claudeRecipe({ home, project, baseUrl, pluginDir: plugin }),
  omp: ({ home, project, baseUrl, plugin }) => ompRecipe({ home, project, baseUrl, extension: join(plugin, "omp", "extension.js") }),
  codex: ({ home, project, baseUrl, plugin }) => codexWithHooks(codexRecipe({ home, project, baseUrl }), plugin),
};

export function wireClient({ client, home, project, baseUrl, plugin, shimDir }) {
  const recipe = RECIPES[client]({ home, project, baseUrl, plugin });
  return { ...recipe, env: { ...recipe.env, PATH: `${shimDir}:${recipe.env.PATH}` } };
}
