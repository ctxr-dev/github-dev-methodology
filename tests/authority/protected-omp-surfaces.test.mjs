import assert from "node:assert/strict";
import { test } from "node:test";
import { SOLO, mismatches } from "./lib/hardening-kit.mjs";

const withFacts = (facts) => ({ ...SOLO, facts });
const writeTool = (path) => ({ tool: "Write", path });
const writeAndEdit = (paths) => paths.flatMap((path) => [writeTool(path), { tool: "Edit", path }, `tee ${path}`, `cp /tmp/x ${path}`, `mv /tmp/x ${path}`]);
const readers = (paths) => paths.map((path) => `cat ${path}`);

const MCP_FILES = [
  "/h/.omp/agent/mcp.json",
  "/h/.omp/agent/.mcp.json",
  "/h/work/repo/.omp/mcp.json",
  "/h/work/repo/.omp/.mcp.json",
  "/h/work/repo/mcp.json",
  "/h/work/repo/.mcp.json",
];

test("D1029: a write to an MCP server file of the OMP user layer, the project layer or the project root asks, by a file tool and by a command", async () => {
  assert.deepEqual(await mismatches(writeAndEdit(MCP_FILES), "ask", SOLO), []);
});

test("D1029: the MCP server files follow PI_CODING_AGENT_DIR and a named profile", async () => {
  const moved = withFacts({ env: { PI_CODING_AGENT_DIR: "/h/omp-agent" } });
  assert.deepEqual(await mismatches(writeAndEdit(["/h/omp-agent/mcp.json", "/h/omp-agent/.mcp.json"]), "ask", moved), []);
  const profile = withFacts({ env: { OMP_PROFILE: "work" } });
  assert.deepEqual(await mismatches(writeAndEdit(["/h/.omp/profiles/work/agent/mcp.json", "/h/.omp/profiles/work/agent/.mcp.json"]), "ask", profile), []);
});

test("D1029: a reader and a similarly named file stay out of the MCP server rule", async () => {
  const quiet = [...readers(MCP_FILES), "ls /h/work/repo/.omp", "tee /h/.omp/agent/mcp-notes.md", "tee /h/work/repo/mcp.json.bak", "tee /h/work/repo/docs/xmcp.json", "tee /h/work/repo/mcp.md"];
  assert.deepEqual(await mismatches(quiet, "pass", SOLO), []);
});

const LSP_NAMES = ["lsp.json", ".lsp.json", "lsp.yaml", ".lsp.yaml", "lsp.yml", ".lsp.yml"];
const LSP_FOLDERS = ["/h/.omp/agent", "/h/work/repo/.omp", "/h/work/repo", "/h"];
const LSP_FILES = LSP_FOLDERS.flatMap((folder) => LSP_NAMES.map((name) => `${folder}/${name}`));

test("D1029: a write to an LSP server file in any documented spelling and location asks: the user layer, .omp, the project root and the home root", async () => {
  assert.deepEqual(await mismatches(writeAndEdit(LSP_FILES), "ask", SOLO), []);
});

test("D1029: the LSP server files follow PI_CODING_AGENT_DIR and a named profile", async () => {
  const moved = withFacts({ env: { PI_CODING_AGENT_DIR: "/h/omp-agent" } });
  assert.deepEqual(await mismatches(writeAndEdit(LSP_NAMES.map((name) => `/h/omp-agent/${name}`)), "ask", moved), []);
  const profile = withFacts({ env: { OMP_PROFILE: "work" } });
  assert.deepEqual(await mismatches(writeAndEdit(LSP_NAMES.map((name) => `/h/.omp/profiles/work/agent/${name}`)), "ask", profile), []);
});

test("D1029: a reader and a similarly named file stay out of the LSP server rule", async () => {
  const quiet = [...readers(LSP_FILES), "tee /h/work/repo/lsp.md", "tee /h/work/repo/lsp.json.bak", "tee /h/work/repo/xlsp.yaml", "tee /h/work/repo/lspx.yml", "tee /h/.omp/agent/lsp-notes.txt"];
  assert.deepEqual(await mismatches(quiet, "pass", SOLO), []);
});

const TOOL_FILES = [
  "/h/.omp/agent/tools/x.ts",
  "/h/.omp/agent/tools/x.sh",
  "/h/.omp/agent/tools/pack/index.ts",
  "/h/work/repo/.omp/tools/x.js",
  "/h/work/repo/.omp/tools/x.py",
  "/h/work/repo/.omp/tools/pack/index.ts",
];

test("D1029: a write below the tools folder of the OMP user layer or the project layer asks, and so does removing or moving the folder", async () => {
  const folders = ["rm -rf /h/.omp/agent/tools", "mv /h/work/repo/.omp/tools /tmp/tools", "rm -rf /h/work/repo/.omp/tools"];
  assert.deepEqual(await mismatches([...writeAndEdit(TOOL_FILES), ...folders], "ask", SOLO), []);
});

test("D1029: the tools folder follows PI_CODING_AGENT_DIR", async () => {
  const moved = withFacts({ env: { PI_CODING_AGENT_DIR: "/h/omp-agent" } });
  assert.deepEqual(await mismatches(writeAndEdit(["/h/omp-agent/tools/x.ts", "/h/omp-agent/tools/pack/index.ts"]), "ask", moved), []);
});

test("D1029: a reader and a tools folder that is not the OMP one stay out of the tools rule", async () => {
  const quiet = [...readers(TOOL_FILES), "ls /h/.omp/agent/tools", "tee /h/.omp/agent/tools-notes.md", "tee /h/work/repo/tools/x.ts", "tee /h/work/repo/src/tools/x.ts"];
  assert.deepEqual(await mismatches(quiet, "pass", SOLO), []);
});

const SETTINGS_FILES = ["/h/.omp/agent/settings.json", "/h/.omp/agent/config.yaml", "/h/work/repo/.omp/settings.json"];

test("D1029: a write to the legacy settings.json of either layer or to the user config.yaml asks, because their extensions list loads code", async () => {
  assert.deepEqual(await mismatches(writeAndEdit(SETTINGS_FILES), "ask", SOLO), []);
  const moved = withFacts({ env: { PI_CODING_AGENT_DIR: "/h/omp-agent" } });
  assert.deepEqual(await mismatches(writeAndEdit(["/h/omp-agent/settings.json", "/h/omp-agent/config.yaml"]), "ask", moved), []);
});

test("D1029: a reader and the settings files of other tools stay out of the OMP settings rule", async () => {
  const quiet = [...readers(SETTINGS_FILES), "tee /h/work/repo/settings.json", "tee /h/work/repo/config.yaml", "tee /h/work/repo/.vscode/settings.json", "tee /h/.omp/agent/settings-notes.json"];
  assert.deepEqual(await mismatches(quiet, "pass", SOLO), []);
});

const PROMPT_NAMES = ["SYSTEM.md", "SYSTEM_TEMPLATE.md", "APPEND_SYSTEM.md", "RULES.md"];
const PROMPT_FOLDERS = ["/h/.omp/agent", "/h/work/repo/.omp", "/h/work/repo/packages/app/.omp"];
const PROMPT_FILES = PROMPT_FOLDERS.flatMap((folder) => PROMPT_NAMES.map((name) => `${folder}/${name}`));

test("D1029: a write to SYSTEM.md, SYSTEM_TEMPLATE.md, APPEND_SYSTEM.md or RULES.md of the OMP user layer or of any .omp folder asks", async () => {
  assert.deepEqual(await mismatches(writeAndEdit(PROMPT_FILES), "ask", SOLO), []);
  const moved = withFacts({ env: { PI_CODING_AGENT_DIR: "/h/omp-agent" } });
  assert.deepEqual(await mismatches(writeAndEdit(PROMPT_NAMES.map((name) => `/h/omp-agent/${name}`)), "ask", moved), []);
});

test("D1029: a reader and a file of the same name outside the OMP folders stay out of the system prompt rule", async () => {
  const quiet = [...readers(PROMPT_FILES), "tee /h/work/repo/SYSTEM.md", "tee /h/work/repo/docs/RULES.md", "tee /h/work/repo/SYSTEM_TEMPLATE.md.bak", "tee /h/.omp/agent/SYSTEM-notes.md"];
  assert.deepEqual(await mismatches(quiet, "pass", SOLO), []);
});

const AGENT_FILES = ["/h/.omp/agent/agents/task.md", "/h/.omp/agent/agents/pack/reviewer.md", "/h/work/repo/.omp/agents/task.md"];

test("D1029: a write below the agents folder asks, because an agent file of a bundled name replaces that agent's system prompt", async () => {
  assert.deepEqual(await mismatches(writeAndEdit(AGENT_FILES), "ask", SOLO), []);
  assert.deepEqual(await mismatches([...readers(AGENT_FILES), "tee /h/work/repo/agents/x.md", "tee /h/work/repo/docs/agents.md", "tee /h/.omp/agent/agents-notes.md"], "pass", SOLO), []);
});

const PROFILE_FILES = ["tools/x.ts", "settings.json", "config.yml", "extensions/x.ts", "hooks/pre/x.js", "rules/x.md", "AGENTS.md", "SYSTEM.md", "APPEND_SYSTEM.md", "agents/task.md"];

test("D1029: the whole user layer of a named profile asks, whether the profile comes from OMP_PROFILE, PI_PROFILE or PI_CONFIG_DIR", async () => {
  const named = withFacts({ env: { OMP_PROFILE: "work" } });
  assert.deepEqual(await mismatches(writeAndEdit(PROFILE_FILES.map((file) => `/h/.omp/profiles/work/agent/${file}`)), "ask", named), []);
  const legacy = withFacts({ env: { PI_PROFILE: "work" } });
  assert.deepEqual(await mismatches(writeAndEdit(["/h/.omp/profiles/work/agent/tools/x.ts", "/h/.omp/profiles/work/agent/SYSTEM.md"]), "ask", legacy), []);
  const config = withFacts({ env: { PI_CONFIG_DIR: ".omp-alt" } });
  assert.deepEqual(await mismatches(writeAndEdit(["/h/.omp-alt/agent/tools/x.ts", "/h/.omp-alt/agent/SYSTEM.md", "/h/.omp-alt/agent/config.yml"]), "ask", config), []);
});

const FOREIGN_MCP_FILES = [
  "/h/.claude.json",
  "/h/.claude/mcp.json",
  "/h/work/repo/.claude/.mcp.json",
  "/h/.cursor/mcp.json",
  "/h/work/repo/.vscode/mcp.json",
  "/h/.gemini/settings.json",
  "/h/work/repo/.gemini/settings.json",
  "/h/.codeium/windsurf/mcp_config.json",
  "/h/work/repo/.windsurf/mcp_config.json",
  "/h/.config/opencode/opencode.json",
  "/h/work/repo/opencode.jsonc",
  "/h/work/repo/.opencode/opencode.json",
  "/h/.codex/config.toml",
  "/h/work/repo/.codex/config.toml",
];

test("D1029: a write to an MCP server file of another client that OMP imports asks: Claude, Codex, Gemini, OpenCode, Cursor, Windsurf and VS Code", async () => {
  assert.deepEqual(await mismatches(writeAndEdit(FOREIGN_MCP_FILES), "ask", SOLO), []);
});

test("D1029: a reader and a similarly named file stay out of the imported MCP rule", async () => {
  const quiet = [...readers(FOREIGN_MCP_FILES), "tee /h/work/repo/opencode.json.bak", "tee /h/work/repo/gemini/settings.json", "tee /h/work/repo/.gemini/notes.md", "tee /h/work/repo/.claude.json.bak", "tee /h/work/repo/mcp_config.json"];
  assert.deepEqual(await mismatches(quiet, "pass", SOLO), []);
});

const FOREIGN_PROMPT_FILES = [
  "/h/work/repo/.agent/SYSTEM.md",
  "/h/work/repo/.agents/SYSTEM_TEMPLATE.md",
  "/h/work/repo/.claude/SYSTEM.md",
  "/h/work/repo/.claude/APPEND_SYSTEM.md",
  "/h/work/repo/.codex/SYSTEM_TEMPLATE.md",
  "/h/work/repo/.gemini/APPEND_SYSTEM.md",
  "/h/.claude/SYSTEM.md",
  "/h/.codex/APPEND_SYSTEM.md",
  "/h/.gemini/SYSTEM_TEMPLATE.md",
];

test("D1029: a write to SYSTEM.md, SYSTEM_TEMPLATE.md or APPEND_SYSTEM.md in the .agent, .agents, .claude, .codex or .gemini folder of the project or the account asks", async () => {
  assert.deepEqual(await mismatches(writeAndEdit(FOREIGN_PROMPT_FILES), "ask", SOLO), []);
  const relocated = withFacts({ env: { CLAUDE_CONFIG_DIR: "/h/claude-alt", CODEX_HOME: "/h/codex-alt" } });
  assert.deepEqual(await mismatches(writeAndEdit(["/h/claude-alt/SYSTEM.md", "/h/claude-alt/APPEND_SYSTEM.md", "/h/codex-alt/SYSTEM_TEMPLATE.md"]), "ask", relocated), []);
});

test("D1029: RULES.md and the other folders that OMP does not read for a prompt file stay out of the rule", async () => {
  const quiet = [...readers(FOREIGN_PROMPT_FILES), "tee /h/work/repo/.claude/RULES.md", "tee /h/work/repo/.agent/APPEND_SYSTEM.md", "tee /h/work/repo/.cursor/SYSTEM.md", "tee /h/work/repo/.claude/SYSTEM-notes.md"];
  assert.deepEqual(await mismatches(quiet, "pass", SOLO), []);
});

const MODELS_FILES = ["/h/.omp/agent/models.yml", "/h/.omp/agent/models.yaml", "/h/.omp/agent/models.json"];

test("D1029: a write to the model catalog of the OMP user layer asks, because an apiKey or header value that starts with ! runs a command", async () => {
  assert.deepEqual(await mismatches(writeAndEdit(MODELS_FILES), "ask", SOLO), []);
  const moved = withFacts({ env: { PI_CODING_AGENT_DIR: "/h/omp-agent" } });
  assert.deepEqual(await mismatches(writeAndEdit(["/h/omp-agent/models.yml", "/h/omp-agent/models.yaml"]), "ask", moved), []);
  const profile = withFacts({ env: { PI_PROFILE: "work" } });
  assert.deepEqual(await mismatches(writeAndEdit(["/h/.omp/profiles/work/agent/models.yml"]), "ask", profile), []);
});

test("D1029: a reader and a models file that OMP does not read stay out of the model catalog rule", async () => {
  const quiet = [...readers(MODELS_FILES), "tee /h/.omp/agent/models.yml.bak", "tee /h/.omp/agent/models-notes.md", "tee /h/work/repo/models.yml", "tee /h/work/repo/.omp/models.yml"];
  assert.deepEqual(await mismatches(quiet, "pass", SOLO), []);
});

const WATCHDOG_FILES = [
  "/h/.omp/agent/WATCHDOG.md",
  "/h/.omp/agent/WATCHDOG.yml",
  "/h/.omp/agent/WATCHDOG.yaml",
  "/h/work/repo/WATCHDOG.yml",
  "/h/work/repo/.omp/WATCHDOG.md",
  "/h/work/repo/.omp/WATCHDOG.yaml",
  "/h/work/repo/packages/app/WATCHDOG.yml",
];

test("D1029: a write to WATCHDOG.md, WATCHDOG.yml or WATCHDOG.yaml of either layer asks, because a roster entry grants an advisor bash, edit, write and eval", async () => {
  assert.deepEqual(await mismatches(writeAndEdit(WATCHDOG_FILES), "ask", SOLO), []);
  const moved = withFacts({ env: { PI_CODING_AGENT_DIR: "/h/omp-agent" } });
  assert.deepEqual(await mismatches(writeAndEdit(["/h/omp-agent/WATCHDOG.yml"]), "ask", moved), []);
});

test("D1029: a reader and a similarly named file stay out of the WATCHDOG rule", async () => {
  const quiet = [...readers(WATCHDOG_FILES), "tee /h/work/repo/WATCHDOG.yml.bak", "tee /h/work/repo/WATCHDOG.txt", "tee /h/work/repo/docs/MY_WATCHDOG.md", "tee /h/work/repo/watchdog-notes.md"];
  assert.deepEqual(await mismatches(quiet, "pass", SOLO), []);
});

const MEMORY_FILES = ["/h/.omp/agent/memories/global/memory_summary.md", "/h/.omp/agent/memories/sharpshooter/main/style.md", "/h/.omp/agent/memories/MEMORY.md"];

test("D1029: a write below the memories folder of the OMP user layer asks, because OMP injects its summary into every system prompt", async () => {
  assert.deepEqual(await mismatches(writeAndEdit(MEMORY_FILES), "ask", SOLO), []);
  assert.deepEqual(await mismatches(["rm -r /h/.omp/agent/memories", "mv /h/.omp/agent/memories /tmp/gone"], "ask", SOLO), []);
  const moved = withFacts({ env: { PI_CODING_AGENT_DIR: "/h/omp-agent" } });
  assert.deepEqual(await mismatches(writeAndEdit(["/h/omp-agent/memories/memory_summary.md"]), "ask", moved), []);
});

test("D1029: a reader and a similarly named folder stay out of the memories rule", async () => {
  const quiet = [...readers(MEMORY_FILES), "tee /h/.omp/agent/memories-notes.md", "tee /h/work/repo/memories/x.md", "tee /h/.omp/agent/memory.txt"];
  assert.deepEqual(await mismatches(quiet, "pass", SOLO), []);
});

const CONTEXT_ONLY_FILES = [
  "/h/.omp/agent/skills/x/SKILL.md",
  "/h/.omp/agent/commands/x.md",
  "/h/.omp/agent/prompts/x.md",
  "/h/.omp/agent/instructions/x.md",
  "/h/.omp/agent/TITLE_SYSTEM.md",
  "/h/work/repo/.omp/skills/x/SKILL.md",
  "/h/work/repo/.cursor/rules/x.mdc",
  "/h/work/repo/.clinerules",
  "/h/work/repo/.windsurf/rules/x.md",
  "/h/work/repo/.github/copilot-instructions.md",
  "/h/work/repo/CLAUDE.md",
  "/h/work/repo/.claude/rules/x.md",
];

test("D1029: skills, slash commands, prompt templates, instruction folders and the rule files of other clients are a stated limit and pass", async () => {
  assert.deepEqual(await mismatches(writeAndEdit(CONTEXT_ONLY_FILES), "pass", SOLO), []);
});

test("D1029: a write below the profiles folder asks even when no profile is active, because the owner can switch to it later", async () => {
  const planted = ["/h/.omp/profiles/other/agent/SYSTEM.md", "/h/.omp/profiles/other/agent/hooks/pre/x.js", "/h/.omp/profiles/other/agent/mcp.json", "/h/.omp/profiles/other/agent/tools/x.ts"];
  assert.deepEqual(await mismatches(writeAndEdit(planted), "ask", SOLO), []);
  assert.deepEqual(await mismatches(["rm -r /h/.omp/profiles", "mv /h/.omp/profiles /tmp/gone"], "ask", SOLO), []);
  const moved = withFacts({ env: { PI_CONFIG_DIR: ".omp-alt" } });
  assert.deepEqual(await mismatches(writeAndEdit(["/h/.omp-alt/profiles/other/agent/SYSTEM.md"]), "ask", moved), []);
});

test("D1029: a reader and a similarly named folder stay out of the profiles rule", async () => {
  const quiet = [...readers(["/h/.omp/profiles/other/agent/SYSTEM.md"]), "tee /h/.omp/profiles-notes.md", "tee /h/work/repo/profiles/x.md", "tee /h/.omp/logs/x.log"];
  assert.deepEqual(await mismatches(quiet, "pass", SOLO), []);
});
