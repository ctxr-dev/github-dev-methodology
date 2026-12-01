import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { readJson, readText } from "./files.mjs";
import { PLUGIN_DIR } from "./versions.mjs";

const COMMANDS = `${PLUGIN_DIR}/skills/calmer/scripts/commands`;
const WORKFLOWS = ".github/workflows";
const ALLOWED_WORKFLOWS = ["release.yml", "publish.yml"];
const WORKFLOW_FILE = /\.ya?ml$/;
const SCHEDULE = /^\s*schedule\s*:/m;
const MANIFESTS = [`${PLUGIN_DIR}/.claude-plugin/plugin.json`, `${PLUGIN_DIR}/.codex-plugin/plugin.json`];
const MANIFEST_KEYS = ["mcpServers", "agents"];

const REFUSED_PATHS = [
  { path: `${PLUGIN_DIR}/agents`, what: "a shipped helper agent" },
  { path: `${PLUGIN_DIR}/.mcp.json`, what: "an MCP server" },
  { path: ".mcp.json", what: "an MCP server" },
  { path: "CODEOWNERS", what: "a generated CODEOWNERS file" },
  { path: ".github/CODEOWNERS", what: "a generated CODEOWNERS file" },
  { path: "docs/CODEOWNERS", what: "a generated CODEOWNERS file" },
  { path: `${COMMANDS}/triage.mjs`, what: "the triage command, which is v2.1 work" },
  { path: `${COMMANDS}/metrics.mjs`, what: "the metrics store, which is v2.1 work" },
  { path: `${COMMANDS}/mcp.mjs`, what: "an MCP server" },
];

function workflowProblems(root) {
  const folder = join(root, WORKFLOWS);
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter((name) => WORKFLOW_FILE.test(name)).sort().flatMap((name) => {
    const path = `${WORKFLOWS}/${name}`;
    if (!ALLOWED_WORKFLOWS.includes(name)) return [`${path} is a workflow that runs on GitHub, and only release.yml and publish.yml may`];
    return SCHEDULE.test(readText(root, path) ?? "") ? [`${path} has a schedule trigger: the pattern data refresh is a manual step at each tag`] : [];
  });
}

function manifestProblems(root) {
  return MANIFESTS.flatMap((path) => {
    const { value } = readJson(root, path);
    return MANIFEST_KEYS.filter((key) => value !== undefined && Object.hasOwn(value, key)).map((key) => `${path} declares ${key}, and v2.0.0 ships no MCP server or helper agent`);
  });
}

export function shippedProblems(root) {
  const paths = REFUSED_PATHS.filter(({ path }) => existsSync(join(root, path))).map(({ path, what }) => `${path} exists: ${what} is not part of v2.0.0`);
  return [...paths, ...workflowProblems(root), ...manifestProblems(root)];
}
