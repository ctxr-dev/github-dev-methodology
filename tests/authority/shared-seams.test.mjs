import assert from "node:assert/strict";
import { test } from "node:test";
import { isFileTool } from "../../plugins/calmer/skills/calmer/scripts/core/authority/file-tools.mjs";
import { hasOption, optionsNamed } from "../../plugins/calmer/skills/calmer/scripts/core/authority/options.mjs";
import * as rowsKit from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-kit.mjs";
import { writesProtectedFile } from "../../plugins/calmer/skills/calmer/scripts/core/authority/rows-file-tools.mjs";
import { contextOf, verdictOf } from "./protected-verdict-lib.mjs";

const FILE_TOOL_NAMES = ["Edit", "Write", "MultiEdit", "NotebookEdit", "apply_patch", "edit", "write", "multiedit", "notebookedit"];
const OTHER_TOOLS = ["Read", "read", "bash", "shell", "mcp", "", "grep"];
const LINKS = { "/h/work/link": "/h/.calmer.configured", "/h/work/state-link": "/h/.calmer/state" };
const realpath = (path) => {
  const link = Object.keys(LINKS).find((key) => path === key || path.startsWith(`${key}/`));
  return link === undefined ? path : `${LINKS[link]}${path.slice(link.length)}`;
};
const ROW_CONTEXT = { account: "/h", calmerHome: "/h/.calmer", cwd: "/h/work/repo", realpath };
const PATHS = [
  ["the sentinel", "/h/.calmer.configured", true],
  ["the switch file", "/h/.calmer/state/switch.json", true],
  ["the switch file by tilde", "~/.calmer/state/switch.json", true],
  ["the sentinel relative to the working folder", "../../.calmer.configured", true],
  ["a link to the sentinel", "/h/work/link", true],
  ["the switch file below a link to the state folder", "/h/work/state-link/switch.json", true],
  ["the switch file by a dot-dot through a link", "/h/work/state-link/../state/switch.json", true],
  ["a near miss of the sentinel", "/h/.calmer.configured.bak", false],
  ["a working file", "/h/work/repo/a.txt", false],
];

const verdictDenies = (tool, path) => verdictOf({ tool, path }, { realpath, facts: { realpath } }).hits.some((hit) => hit.rule === "sentinel-file-tool" && hit.decision === "deny");

test("one list names the file tools, in any letter case, and no other tool is on it", () => {
  for (const tool of FILE_TOOL_NAMES) assert.equal(isFileTool(tool), true, tool);
  for (const tool of OTHER_TOOLS) assert.equal(isFileTool(tool), false, String(tool));
  for (const value of [undefined, null, 5, {}]) assert.equal(isFileTool(value), false, String(value));
});

test("the always-deny row and the protected verdict agree on every tool and every spelling of the sentinel and the switch file", () => {
  for (const tool of [...FILE_TOOL_NAMES, ...OTHER_TOOLS]) {
    for (const [label, path, protectedPath] of PATHS) {
      const expected = protectedPath && isFileTool(tool);
      assert.equal(writesProtectedFile({ tool, path }, ROW_CONTEXT), expected, `row: ${tool} ${label}`);
      assert.equal(verdictDenies(tool, path), expected, `verdict: ${tool} ${label}`);
    }
  }
});

test("the protected verdict reads the context it was built with, so the agreement above is not vacuous", () => {
  assert.equal(contextOf({ realpath }).cwd, "/h/work/repo");
  assert.equal(verdictDenies("Edit", "/h/work/link"), true);
  assert.equal(verdictDenies("Edit", "/h/work/repo/a.txt"), false);
});

test("one optionsNamed reads an option list, takes any number of names and the rows kit has none of its own", () => {
  const options = [{ names: ["field"] }, { names: ["raw-field"] }, { names: ["method"] }, { names: ["no-verify", "no-verify-x"] }];
  assert.equal(optionsNamed(options, "method").length, 1);
  assert.equal(optionsNamed(options, "field", "raw-field").length, 2);
  assert.equal(optionsNamed(options, "no-verify-x").length, 1);
  assert.equal(optionsNamed(options, "input").length, 0);
  assert.equal(optionsNamed(options).length, 0);
  assert.equal("optionsNamed" in rowsKit, false);
});

test("hasOption and the rows kit hasNamed answer from the same reader", () => {
  const command = { options: [{ names: ["field"] }, { names: ["raw-field"] }] };
  for (const names of [["field"], ["raw-field"], ["field", "raw-field"], ["input", "raw-field"], ["input"], ["input", "method"]]) {
    assert.equal(rowsKit.hasNamed(command, ...names), optionsNamed(command.options, ...names).length > 0, names.join());
    assert.equal(hasOption(command.options, ...names), rowsKit.hasNamed(command, ...names), names.join());
  }
});
