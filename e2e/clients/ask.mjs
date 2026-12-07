import { adapter as claude } from "../../plugins/calmer/skills/calmer/scripts/clients/claude/adapter.mjs";
import { adapter as codex } from "../../plugins/calmer/skills/calmer/scripts/clients/codex/adapter.mjs";
import { adapter as omp } from "../../plugins/calmer/skills/calmer/scripts/clients/omp/adapter.mjs";
import { check, reached } from "./evidence.mjs";

const ADAPTERS = Object.freeze({ claude, codex, omp });

export const ASK_SETTINGS = Object.freeze([
  { id: "claude-bypass", client: "claude", mode: "bypassPermissions", fact: "askUnderBypass" },
  { id: "claude-print", client: "claude", mode: "-p", fact: "askWithoutUi" },
  { id: "omp-no-ui", client: "omp", mode: "no UI", fact: "askWithoutUi" },
  { id: "codex-exec", client: "codex", mode: "exec", fact: "askWithoutUi" },
]);

export const clientAnswer = (setting, adapters = ADAPTERS) => adapters[setting.client].facts[setting.fact];

export function askChecks({ setting, requests, reason, ranText }) {
  const label = `ask in ${setting.client} ${setting.mode}`;
  return [
    check(`${label}: the ask reached the model as an error`, reached(requests, reason), "no model request held the ask reason"),
    check(`${label}: the asked command did not run`, !requests.some((entry) => entry.bodyText.includes(ranText)), "a model request held the line that only a command that ran prints"),
  ];
}

export function askRecord({ setting, requests, reason, adapters }) {
  return { id: setting.id, client: setting.client, mode: setting.mode, clientAnswer: clientAnswer(setting, adapters), reasonReached: reached(requests, reason) };
}
