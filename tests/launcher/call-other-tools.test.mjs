import assert from "node:assert/strict";
import { join } from "node:path";
import { after, test } from "node:test";
import { engineCalls, normalizeCall } from "../../plugins/calmer/skills/calmer/scripts/clients/call.mjs";
import { ADAPTERS } from "../../plugins/calmer/skills/calmer/scripts/clients/detect.mjs";
import { decide } from "../../plugins/calmer/skills/calmer/scripts/core/authority/decide.mjs";
import { bareContext, buildHome } from "../authority/lib/home-kit.mjs";

const home = buildHome();
after(() => home.remove());

const SWITCH_FILE = join(home.account, ".calmer", "state", "switch.json");
const callOf = (tool, input) => normalizeCall(ADAPTERS.omp, { tool_name: tool, tool_input: input, cwd: home.cwd });
const verdictsOf = (call) => Promise.all(engineCalls(call).map((engine) => decide(engine, bareContext(home))));

test("an OMP tool that the adapter does not list is judged as an edit on every path field it carries", async () => {
  for (const field of ["path", "file_path", "notebook_path"]) {
    const call = callOf("ast_edit", { [field]: SWITCH_FILE });
    assert.equal(engineCalls(call)[0]?.tool, "edit", field);
    const [verdict] = await verdictsOf(call);
    assert.deepEqual([verdict.decision, verdict.rule], ["deny", "sentinel-file-tool"], field);
  }
});

test("an unlisted tool that names an ordinary file is allowed", async () => {
  const [verdict] = await verdictsOf(callOf("ast_edit", { path: join(home.cwd, "src", "a.js") }));
  assert.equal(verdict.decision, "allow");
});

test("the path of an unlisted tool is judged first and the fields of the tool are still scanned", () => {
  const engines = engineCalls(callOf("ast_edit", { path: SWITCH_FILE, replacement: "x" }));
  assert.deepEqual(engines.map((engine) => engine.tool), ["edit", "mcp"]);
  assert.equal(engines[0].path, SWITCH_FILE);
  assert.equal(engines[1].name, "ast_edit");
});

test("a tool that names no path, an MCP tool and a read tool carry no file path", () => {
  assert.deepEqual(callOf("ast_edit", { pattern: "x" }).paths, []);
  assert.deepEqual(engineCalls(callOf("ast_edit", { pattern: "x" })).map((engine) => engine.tool), ["mcp"]);
  assert.deepEqual(callOf("mcp__server__tool", { path: SWITCH_FILE }).paths, []);
  assert.deepEqual(engineCalls(callOf("mcp__server__tool", { path: SWITCH_FILE })).map((engine) => engine.tool), ["mcp"]);
  assert.deepEqual(callOf("read", { path: SWITCH_FILE }).paths, []);
  assert.deepEqual(engineCalls(callOf("read", { path: SWITCH_FILE })), []);
});
