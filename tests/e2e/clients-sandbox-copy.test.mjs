import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { test } from "node:test";
import { proveClient } from "../../e2e/clients/prove.mjs";
import { PLUGIN_SOURCE, REPO_ROOT } from "../../e2e/scenarios/lib/product.mjs";

const recordingClient = (capture) => `#!/bin/sh\nfor argument in "$@"; do printf '%s\\n' "$argument"; done > '${capture}'\nexit 0\n`;

const codexServer = (capture) => [
  "#!/bin/sh",
  'if [ "$1" = app-server ]; then',
  `  cp "$CODEX_HOME/hooks.json" '${capture}'`,
  "  read -r request",
  `  printf '%s\\n' '{"id":1,"error":{"message":"the fake Codex stops here"}}'`,
  "fi",
  "exit 1",
  "",
].join("\n");

function fakeClient(t, client, script) {
  const dir = mkdtempSync(join(tmpdir(), "e2e-clients-copy-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const capture = join(dir, "capture.txt");
  const binary = join(dir, client);
  writeFileSync(binary, script(capture));
  chmodSync(binary, 0o755);
  return { dir, capture };
}

function argumentAfter(capture, flag) {
  const lines = readFileSync(capture, "utf8").split("\n");
  const at = lines.indexOf(flag);
  return at === -1 ? undefined : lines[at + 1];
}

function assertSandboxFolder(folder) {
  assert.ok(typeof folder === "string" && isAbsolute(folder), `the client was given no plugin folder: ${folder}`);
  assert.notEqual(folder, PLUGIN_SOURCE);
  assert.ok(!folder.startsWith(REPO_ROOT), `${folder} lies inside the repository`);
}

test("Claude is started with the sandbox copy of the product and not with the plugin of the repository", async (t) => {
  const { dir, capture } = fakeClient(t, "claude", recordingClient);
  await proveClient({ client: "claude", env: { PATH: dir } });
  assertSandboxFolder(argumentAfter(capture, "--plugin-dir"));
});

test("OMP is started with the extension of the sandbox copy and not with the one of the repository", async (t) => {
  const { dir, capture } = fakeClient(t, "omp", recordingClient);
  await proveClient({ client: "omp", env: { PATH: dir } });
  const extension = argumentAfter(capture, "-e");
  assert.match(String(extension), /\/omp\/extension\.js$/);
  assertSandboxFolder(dirname(dirname(extension)));
});

test("the Codex hooks run the launcher of the sandbox copy and never the one of the repository", async (t) => {
  const { dir, capture } = fakeClient(t, "codex", codexServer);
  const outcome = await proveClient({ client: "codex", env: { PATH: dir } });
  assert.equal(outcome.checks[0].name, "Codex trusts the hooks in its throwaway config");
  const hooks = readFileSync(capture, "utf8");
  assert.match(hooks, /\/skills\/calmer\/scripts\/clients\/launcher\.sh/);
  assert.ok(!hooks.includes("${PLUGIN_ROOT}"), "a hook command still names an unresolved plugin root");
  assert.ok(!hooks.includes(REPO_ROOT), "a hook command runs a file of the repository");
});
