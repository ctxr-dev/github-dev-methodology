import { fileURLToPath } from "node:url";
import { LOCK_KEYS } from "./cards.mjs";
import { codexHome } from "./codex-rules.mjs";

export const SCRIPT_PATH = fileURLToPath(new URL("../../calmer.mjs", import.meta.url));

const processEnvOf = (env) => env.processEnv ?? {};

export const codexFolder = (env) => codexHome({ account: env.account, env: processEnvOf(env) });

export function codexRulesInputs(env) {
  return { account: env.account, env: processEnvOf(env), scriptPath: env.scriptPath ?? SCRIPT_PATH, template: env.template, atomic: env.atomic };
}

export const globalEntries = (set) => Object.fromEntries(LOCK_KEYS.filter((key) => Object.hasOwn(set ?? {}, key)).map((key) => [key, set[key]]));
