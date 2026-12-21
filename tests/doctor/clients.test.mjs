import assert from "node:assert/strict";
import { test } from "node:test";
import { clientsLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/clients.mjs";
import { limitLines, maskingLines } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/limits.mjs";
import { compareVersions, isAbove, isBelow } from "../../plugins/calmer/skills/calmer/scripts/core/doctor/versions.mjs";
import { ADAPTERS, claude, codex, doctorWorld, levels, omp } from "./lib/world.mjs";

const claudeAt = (version) => ({ CLAUDE_CODE_EXECPATH: `/opt/claude/${version}` });

test("versions compare by number and a two-part floor works", () => {
  assert.equal(compareVersions("2.1.145", "2.1.300"), -1);
  assert.equal(compareVersions("0.148", "0.148.0"), 0);
  assert.equal(compareVersions("19.3.0", "18.14.1"), 1);
  assert.equal(compareVersions("abc", "1.0.0"), null);
  assert.equal(isBelow("2.1.9", "2.1.10"), true);
  assert.equal(isAbove("0.134.0", "0.134.0"), false);
});

test("a healthy machine reads one Clients line that names the three clients", (t) => {
  const { ports } = doctorWorld(t);
  const lines = clientsLines(ports);
  assert.deepEqual(levels(lines), ["ok"]);
  assert.equal(lines[0].message, "Clients: Claude, Codex and OMP are inside the range that Calmer tested");
  assert.equal(lines[0].details.length, 3);
});

test("a client newer than testedUpTo is yellow with the untested line, never red", (t) => {
  const { ports } = doctorWorld(t, { env: claudeAt("2.1.300"), ancestor: "claude" });
  const [line] = clientsLines(ports);
  assert.equal(line.level, "warn");
  assert.equal(line.message, "Clients: locks untested on claude 2.1.300");
});

test("a client below the minimum is red and says that scoped degrades to ask", (t) => {
  const { ports } = doctorWorld(t, { env: claudeAt("2.1.100") });
  const [line] = clientsLines(ports);
  assert.equal(line.level, "fail");
  assert.match(line.message, /older than 2\.1\.145/);
  assert.match(line.message, /every scoped answer there acts as ask/);
});

test("a Claude below the fail-open version is a loud yellow that degrades scoped", (t) => {
  const { ports } = doctorWorld(t, { env: claudeAt("2.1.200") });
  const [line] = clientsLines(ports);
  assert.equal(line.level, "warn");
  assert.match(line.message, /lets a command through when its hook fails/);
  assert.match(line.message, /scoped answer there acts as ask/);
});

test("a client whose denyForm is none is red with locks not enforced", (t) => {
  const none = { ...omp, denyForm: "none" };
  const { ports } = doctorWorld(t, { ports: { clients: new Map([["omp", none]]) } });
  const [line] = clientsLines(ports);
  assert.equal(line.level, "fail");
  assert.match(line.message, /locks not enforced on OMP/);
});

test("Codex results are stated as not masked, with the failed-call output", () => {
  const lines = maskingLines([codex]);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /Codex hooks mask no result: Codex ignores a replaced result/);
  assert.match(lines[0], /Calmer sends no other reply that hides one, so shell, patch and MCP output reaches the model as it is/);
  assert.match(lines[0], /updatedToolOutput and updatedMCPToolOutput/);
  assert.match(lines[1], /output of a failed call is not masked on Codex/);
});

test("Claude states only that a failed call is not masked, and OMP states nothing", () => {
  assert.deepEqual(maskingLines([claude]), ["The output of a failed call is not masked on Claude."]);
  assert.deepEqual(maskingLines([omp]), []);
});

test("a client with no result hook is stated as masking nothing", () => {
  const bare = { ...claude, facts: { ...claude.facts, resultEvent: null } };
  assert.deepEqual(maskingLines([bare]), ["Claude has no result hook, so no result is masked there."]);
});

test("the limits line is one line, and --all details hold the OMP, timing and copy limits", (t) => {
  const { ports } = doctorWorld(t);
  const [line] = limitLines(ports);
  assert.equal(line.level, "ok");
  assert.match(line.message, /calmer doctor --all/);
  const text = line.details.join("\n");
  for (const needle of ["`eval` cell runs shell commands that no `tool_call` event shows", "extension that loads after Calmer", "client switch in a file or in managed policy", "OMP `disabledExtensions`, a project `extensions` list", "quiet machine", "unmasked copy of a large result", "on Claude Code in `tool-results/<id>.txt`, on OMP in its session artifacts and the `details` of a result", "model reads it only through a masked tool result (Read, Grep, a shell read or an MCP text result)"]) assert.ok(text.includes(needle), needle);
});

test("a machine with no OMP prints no OMP limit", (t) => {
  const { ports } = doctorWorld(t, { names: ["claude", "codex"] });
  assert.doesNotMatch(limitLines(ports)[0].details.join("\n"), /`eval` cell/);
});

test("the rows that a broken hook does not cover are stated in the limits and listed with the run-time part of the protected set", (t) => {
  const { ports } = doctorWorld(t);
  const [limits, uncovered] = limitLines(ports);
  assert.ok(limits.details.some((text) => text.startsWith("When the hook itself is broken, only the rows that the fallback list covers still deny (for example a push")));
  assert.ok(limits.details.some((text) => text.includes("`doctor` names only the rows of the protected paths that the list does not cover and the paths that the list cannot hold because they are read at run time")));
  assert.match(uncovered.message, /^Not covered while the hook is broken: .*calmer doctor --all names them$/);
  const text = uncovered.details.join("\n");
  assert.match(text, /^The rows of the protected paths \(calmer-home/);
  for (const part of ["state/git-config-files", "node, git, gh and ps", "catalogPath names on OMP", "client home that its variable moves"]) assert.ok(text.includes(part), part);
  assert.ok(Object.keys(ADAPTERS).length === 3);
});
