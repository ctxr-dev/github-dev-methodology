import { buildSessionContext } from "../core/context/session.mjs";
import { checkRulesPath, rulesPath } from "../core/init/codex-rules.mjs";
import { guideLines } from "../core/size/guide.mjs";
import { driftLines } from "./drift-session.mjs";
import { readProof } from "./probe.mjs";
import { refreshGitConfigRecord } from "./session-record.mjs";
import { resolveState } from "./state.mjs";

const SWITCH_TO_BANNER = Object.freeze({ guard: "locks", secrets: "secrets" });
export const PROBE_LINE = "Run calmer probe once in this session: Calmer's hook must deny it, and that denial proves that this client obeys the locks.";

function bannerSwitches(switches) {
  return Object.entries(SWITCH_TO_BANNER).filter(([kind]) => switches[kind].active).map(([kind, name]) => ({ kind: name, until: Date.parse(switches[kind].until) }));
}

function codexRulesOf({ client, env, ports }) {
  if (client !== "codex") return null;
  let text;
  try {
    text = ports.readFile(rulesPath({ account: ports.account, env }), "utf8");
  } catch {
    return null;
  }
  return checkRulesPath({ text, scriptPath: ports.script, versionlessPath: ports.versionlessPath ?? null });
}

export async function sessionText({ client, adapter, payload, env, ports }) {
  const state = resolveState({ home: ports.home, cwd: payload.cwd ?? null, ports });
  await refreshGitConfigRecord({ ports, state, cwd: payload.cwd });
  const version = adapter.version(env, ports);
  const known = readProof({ home: ports.home, client });
  const proved = known !== null && version !== null && known.version === version;
  const built = buildSessionContext({
    active: state.setUp,
    effective: state.effective,
    registry: state.registry,
    switches: bannerSwitches(ports.switches),
    splitting: guideLines(state.splittingGuide ?? "on"),
    codexRules: codexRulesOf({ client, env, ports }),
    env,
    account: ports.account,
    client: version === null ? null : { id: client, version, testedUpTo: adapter.facts.testedUpTo },
    now: ports.now(),
  });
  if (built.text === "") return "";
  const base = proved ? built.text : `${built.text}\n${PROBE_LINE}`;
  return [base, ...(await driftLines({ ports, state, env }))].join("\n");
}

const SHAPE_FORMS = Object.freeze({
  json: ({ event, field }, text) => ({ hookSpecificOutput: { hookEventName: event, [field]: text } }),
  extension: ({ field }, text) => ({ [field]: text }),
});

const isName = (value) => typeof value === "string" && value !== "";

function formOf(shape) {
  const named = typeof shape === "object" && shape !== null && isName(shape.event) && isName(shape.field);
  return named && Object.hasOwn(SHAPE_FORMS, shape.output) ? SHAPE_FORMS[shape.output] : null;
}

export async function sessionOut({ client, adapter, payload, env, ports }) {
  const shape = adapter.sessionStartShape;
  const form = formOf(shape);
  if (form === null) throw new Error(`calmer: no usable SessionStart shape for the client "${client}"`);
  const text = await sessionText({ client, adapter, payload, env, ports });
  return text === "" ? {} : form(shape, text);
}
