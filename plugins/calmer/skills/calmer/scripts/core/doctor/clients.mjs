import { untestedLine } from "../context/session.mjs";
import { fail, ok, warn } from "./lines.mjs";
import { clientName, listWords } from "./text.mjs";
import { isAbove, isBelow } from "./versions.mjs";

const DEGRADES = "Until you update it, every scoped answer there acts as ask.";

function floorProblem(adapter, version) {
  const { minimum, failsOpenBelow } = adapter.floors;
  const name = clientName(adapter.id);
  if (minimum !== undefined && isBelow(version, minimum)) return fail(`clients.${adapter.id}`, `Clients: ${name} ${version} is older than ${minimum}, the oldest version Calmer supports. ${DEGRADES}`);
  if (failsOpenBelow !== undefined && isBelow(version, failsOpenBelow)) return warn(`clients.${adapter.id}`, `Clients: ${name} ${version} lets a command through when its hook fails; update to ${adapter.floors.recommended ?? failsOpenBelow} or newer. ${DEGRADES}`);
  return null;
}

function adapterProblems(env, adapter) {
  if (adapter.denyForm === "none") return [fail(`clients.${adapter.id}`, `Clients: locks not enforced on ${clientName(adapter.id)}: it has no way to block a call.`)];
  const version = adapter.version(env);
  if (version === null) return [];
  const below = floorProblem(adapter, version);
  if (below !== null) return [below];
  return isAbove(version, adapter.facts.testedUpTo) ? [warn(`clients.${adapter.id}`, `Clients: ${untestedLine(adapter.id, version)}`)] : [];
}

function detailOf(env, adapter) {
  const version = adapter.version(env);
  const floor = adapter.floors.minimum ?? "none";
  return `${clientName(adapter.id)}: ${version === null ? "version not known here" : `version ${version}`}; oldest supported ${floor}; tested up to ${adapter.facts.testedUpTo}`;
}

export function clientsLines(ports) {
  const adapters = [...ports.clients.values()];
  const problems = adapters.flatMap((adapter) => adapterProblems(ports.env, adapter));
  if (problems.length > 0) return problems;
  const names = listWords(adapters.map((adapter) => clientName(adapter.id)));
  if (adapters.length === 0) return [warn("clients", "Clients: this run was given no client adapter, so no client is checked")];
  return [ok("clients", `Clients: ${names} ${adapters.length === 1 ? "is" : "are"} inside the range that Calmer tested`, adapters.map((adapter) => detailOf(ports.env, adapter)))];
}
