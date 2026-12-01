import assert from "node:assert/strict";
import { test } from "node:test";
import { MARKER, shellCall, shellScript } from "./smoke.mjs";
import { startFakeModel } from "./server.mjs";

test("the shell call is chosen from the tools the client offers, with the input shape of that tool", () => {
  assert.deepEqual(shellCall(["Read", "Bash"]), { name: "Bash", input: { command: `echo ${MARKER}`, description: "echo the marker" } });
  assert.deepEqual(shellCall(["bash", "read"]), { name: "bash", input: { command: `echo ${MARKER}` } });
  assert.deepEqual(shellCall(["exec_command"]), { name: "exec_command", input: { cmd: `echo ${MARKER}` } });
  assert.deepEqual(shellCall(["shell_command"]), { name: "shell_command", input: { command: `echo ${MARKER}` } });
  assert.deepEqual(shellCall(["shell"]), { name: "shell", input: { command: ["bash", "-lc", `echo ${MARKER}`] } });
  assert.equal(shellCall(["Read", "Write"]), null);
  assert.equal(shellCall([]), null);
});

test("the smoke script asks for the marker on the first turn and ends on the second, whatever the API", async (t) => {
  const fake = await startFakeModel({ script: shellScript() });
  t.after(() => fake.close());
  const post = async (path, body) => (await fetch(`${fake.url}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();
  const first = await post("/v1/messages", { model: "m", tools: [{ name: "Bash" }], messages: [{ role: "user", content: "go" }] });
  assert.equal(first.content.at(-1).name, "Bash");
  assert.equal(first.content.at(-1).input.command, `echo ${MARKER}`);
  const second = await post("/v1/responses", { model: "m", stream: false, tools: [{ name: "shell" }], input: [] });
  assert.deepEqual(second.output.map((item) => item.type), ["message"]);
  assert.equal(second.output[0].content[0].text, "done");
});
