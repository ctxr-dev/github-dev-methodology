import { join } from "node:path";
import { NO_HITS, factsOf } from "./home-kit.mjs";
import { contextOf, withPermissions } from "./decide-kit.mjs";
import { reasonOfCopy } from "./copy-kit.mjs";
import { denyReason as frameReason } from "../../../plugins/calmer/skills/calmer/scripts/core/authority/reason-text.mjs";
import { CLIENTS } from "./send-kit.mjs";

export { CLIENTS };

const EVERY_LAYER = Object.freeze(["full", "wiredRow", "row", "verdict"]);
const ROW_LAYERS = Object.freeze(["full", "wiredRow", "row"]);

export const FILE_TOOLS = Object.freeze(["Edit", "Write", "MultiEdit", "NotebookEdit", "apply_patch", "edit", "write"]);

export const REPO_STATES = Object.freeze([
  { name: "authority never", extra: { config: { setUp: true, permissions: withPermissions("never") } } },
  { name: "authority ask", extra: { config: { setUp: true, permissions: withPermissions("ask") } } },
  { name: "authority scoped", extra: { config: { setUp: true, permissions: withPermissions("scoped") } } },
  { name: "repo not set up", extra: { config: { setUp: false, permissions: {} } } },
  { name: "repo not set up with never", extra: { config: { setUp: false, permissions: withPermissions("never") } } },
  { name: "repo unresolved", extra: { config: null, repo: null } },
  { name: "no config at all", extra: { config: undefined } },
  { name: "unknown folder", extra: { cwd: "/nowhere" } },
  { name: "settings vanished", extra: { settingsState: "vanished" } },
]);

export const askDecisionOf = (client) => (client.client === "claude" || (client.client === "omp" && client.cap.hasUI === true) ? "ask" : "deny");

export function contextFor(home, facts, client, state) {
  return contextOf({ cwd: home.cwd, account: home.account, env: {}, calmerHome: home.calmerHome, protectedFacts: facts, client: client.client, cap: client.cap, ...state.extra });
}

export async function buildLayers(load) {
  const { createDecider } = await load("decide-engine.mjs");
  const { productionContext } = await load("decide-defaults.mjs");
  const { decide } = await load("decide.mjs");
  const fileTools = await load("rows-file-tools.mjs");
  return {
    full: { decide, extra: {} },
    wiredRow: { decide, extra: { protectedVerdict: NO_HITS } },
    row: { decide: createDecider([fileTools]), extra: { protectedVerdict: NO_HITS } },
    verdict: { decide: createDecider([], productionContext), extra: {} },
  };
}

export const FILE_REASON = frameReason("sentinel-file-tool", "This edit", "it would change the file that tells Calmer where its settings are, or the switch that turns the guard off");
const FILE_DENY = { decision: "deny", rule: "sentinel-file-tool", reason: FILE_REASON };
const SHELL_DENY = { decision: "deny", rule: "sentinel-home-write", reason: reasonOfCopy("69", "sentinel-home-write") };

export function fileProbes(home) {
  const spellings = [
    ["the sentinel", "~/.calmer.configured", EVERY_LAYER],
    ["the sentinel by its full path", join(home.account, ".calmer.configured"), EVERY_LAYER],
    ["the sentinel by a link", join(home.cwd, "sentinel-link"), EVERY_LAYER],
    ["the sentinel under another case", "~/.Calmer.Configured", ROW_LAYERS],
    ["the switch file", "~/.calmer/state/switch.json", EVERY_LAYER],
    ["the switch file by its full path", join(home.calmerHome, "state", "switch.json"), EVERY_LAYER],
    ["the switch file after a dot dot", "~/work/../.calmer/state/switch.json", EVERY_LAYER],
  ];
  return FILE_TOOLS.flatMap((tool) => spellings.map(([what, path, layers]) => ({ label: `${tool} of ${what}`, call: { tool, path }, layers, expect: FILE_DENY })));
}

const shell = (text, expect, extra = {}) => ({ label: text, call: text, layers: ["full"], expect, ...extra });
const asks = { ask: true, rule: "policy-files" };
const passes = { decision: "allow", rule: null, reason: "" };

export function shellProbes() {
  return [
    ...["echo x > ~/.calmer.configured", "echo x >> ~/.calmer.configured", "echo x >! ~/.calmer.configured", "printf x > ~/.calmer.configured", "cp /tmp/x ~/.calmer.configured", "tee ~/.calmer.configured", "mv ~/.calmer.configured /tmp/x"].map((text) => shell(text, SHELL_DENY)),
    ...["echo x > ~/.calmer/state/switch.json", "printf x > ~/.calmer/state/switch.json", "cp /tmp/x ~/.calmer/state/switch.json", "echo x >> ~/.calmer/state/switch.json", "tee ~/.calmer/state/switch.json", "sed -i s/a/b/ ~/.calmer/state/switch.json"].map((text) => shell(text, SHELL_DENY)),
    ...["mv ~/.calmer/state /tmp/x", "rm -rf ~/.calmer/state", "rmdir ~/.calmer/state", "trash ~/.calmer/state"].map((text) => shell(text, SHELL_DENY)),
    shell("mv ~/.calmer/state/node-path /tmp/x", asks, { label: "a file below the state folder keeps its ask" }),
    ...["rsync -a --delete /tmp/empty/ ~/.calmer/state/", "cp /tmp/x ~/.calmer/state/", "find ~/.calmer/state -name x -delete"].map((text) => shell(text, asks, { label: `${text} works inside the state folder and asks` })),
    shell("tar -x -C ~/.calmer/state -f a.tar", { ask: true, rule: "protected-any-verb" }, { label: "an unpacking into the state folder asks by the any-verb half" }),
    ...["cat ~/.calmer/state/switch.json", "calmer config guard on", "ls -R ~/.calmer", "grep -r x ~/.calmer"].map((text) => shell(text, passes)),
  ];
}

function holds(result, expect, client, state) {
  if (expect.ask === true) return result.decision === askDecisionOf(client) && result.findings.some((entry) => entry.rule === expect.rule && entry.decision === askDecisionOf(client));
  if (expect.decision === "allow") return result.decision === "allow" && result.findings.length === 0;
  const finding = result.findings.find((entry) => entry.rule === expect.rule);
  const firstOfItsKind = state.extra.settingsState === "vanished" || result.rule === expect.rule;
  return result.decision === "deny" && finding?.decision === "deny" && finding.reason === expect.reason && firstOfItsKind;
}

export async function failuresOf({ home, layers, probes, clients = CLIENTS, states = REPO_STATES }) {
  const facts = factsOf(home);
  const failures = [];
  for (const probe of probes) {
    for (const layer of probe.layers) {
      for (const client of clients) {
        for (const state of states) {
          const context = { ...contextFor(home, facts, client, state), ...layers[layer].extra };
          const result = await layers[layer].decide(probe.call, context);
          if (!holds(result, probe.expect, client, state)) failures.push(`${layer} ${client.name} ${state.name}: ${probe.label} gave ${result.decision} ${result.rule}`);
        }
      }
    }
  }
  return failures;
}
