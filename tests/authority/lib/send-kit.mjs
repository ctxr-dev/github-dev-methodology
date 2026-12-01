import { createDecider } from "../../../plugins/calmer/skills/calmer/scripts/core/authority/decide-engine.mjs";
import * as lock from "../../../plugins/calmer/skills/calmer/scripts/core/authority/rows-lock.mjs";
import { contextOf } from "./decide-kit.mjs";

export const CLIENTS = Object.freeze([
  { name: "claude", client: "claude", cap: {} },
  { name: "codex", client: "codex", cap: {} },
  { name: "omp with a screen", client: "omp", cap: { hasUI: true } },
  { name: "omp without a screen", client: "omp", cap: { hasUI: false } },
]);

const PLAIN = /^[A-Za-z0-9_@%+=:,./~*-]+$/;

export const shellText = (words) => words.map((word) => (PLAIN.test(word) ? word : word.includes("$") ? `"${word}"` : `'${word}'`)).join(" ");

export function outboundOf(verdict = { kind: "clean" }) {
  const requests = [];
  const outbound = async (request) => {
    requests.push(request);
    return typeof verdict === "function" ? verdict(request) : verdict;
  };
  return Object.assign(outbound, { requests });
}

const bare = createDecider([]);
const locked = createDecider([lock]);

export async function sendOf(call, { client = CLIENTS[0], verdict, extra = {}, locks = false } = {}) {
  const outbound = outboundOf(verdict);
  const result = await (locks ? locked : bare)(call, contextOf({ client: client.client, cap: client.cap, outbound, ...extra }));
  return { result, requests: outbound.requests };
}

export const asked = (requests) => requests.map(({ class: kind, id }) => ({ class: kind, id }));

export const ruleOf = (result, rule) => result.findings.find((entry) => entry.rule === rule);
