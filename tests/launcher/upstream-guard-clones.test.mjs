import assert from "node:assert/strict";
import { test } from "node:test";
import { runHook } from "../../plugins/calmer/skills/calmer/scripts/clients/hook.mjs";
import { cloneOf } from "./lib/folder-clone.mjs";
import { OWN_REPO, SECRET_REPO, UPSTREAM, upstreamWorld } from "./lib/upstream-world.mjs";

const STOP = "The text holds the name of one of your repositories. Take it out, then try again.";
const UPSTREAM_URL = `https://github.com/${UPSTREAM}.git`;
const OWN_URL = `https://github.com/${OWN_REPO}.git`;
const THIRD_URL = "https://github.com/someone/else.git";
const SAY = `see ${SECRET_REPO}`;
const CLIENTS = Object.freeze([["claude", "Bash"], ["codex", "Bash"], ["omp", "bash"]]);
const AUTHORITIES = Object.freeze(["ask", "scoped"]);

const UPSTREAM_SHAPES = Object.freeze({
  "a fork with a remote named upstream": (t) => cloneOf(t, { origin: OWN_URL, upstream: UPSTREAM_URL }),
  "a clone with only a remote named upstream": (t) => cloneOf(t, { upstream: UPSTREAM_URL }),
  "a clone whose gh default repository is the upstream": (t) => cloneOf(t, { origin: OWN_URL }, { resolved: { origin: UPSTREAM } }),
});

const UNRELATED_SHAPES = Object.freeze({
  "a clone of the user with no other remote": (t) => cloneOf(t, { origin: OWN_URL }),
  "a fork with a remote named upstream that is another repository": (t) => cloneOf(t, { origin: OWN_URL, upstream: THIRD_URL }),
  "a clone whose gh default repository is another repository": (t) => cloneOf(t, { origin: OWN_URL }, { resolved: { origin: "someone/else" } }),
});

async function answer(world, [client, tool], command, cwd) {
  const payload = { session_id: "sess-1", hook_event_name: "PreToolUse", tool_name: tool, tool_input: { command }, cwd, permission_mode: "default" };
  const { d, r } = await runHook({ client, event: "PreToolUse", payload, env: {}, ports: world.ports({ cwd }) });
  return { d, r: String(r) };
}

for (const authority of AUTHORITIES) {
  test(`a private name in a gh send is stopped from a clone the upstream is reachable from, as when the send names the upstream (authority ${authority})`, async (t) => {
    const world = await upstreamWorld(t, { authority });
    const own = cloneOf(t, { origin: OWN_URL });
    for (const [shape, make] of Object.entries(UPSTREAM_SHAPES)) {
      const clone = make(t);
      for (const caller of CLIENTS) {
        const control = await answer(world, caller, `gh issue comment 7 -R ${UPSTREAM} -b "${SAY}"`, own);
        assert.equal(control.d, "deny", `${caller[0]}: ${shape}: the control that names the upstream`);
        assert.deepEqual(await answer(world, caller, `gh issue comment 7 -b "${SAY}"`, clone), control, `${caller[0]}: ${shape}: from the clone`);
        assert.deepEqual(await answer(world, caller, `GIT_DIR=${clone}/.git gh issue comment 7 -b "${SAY}"`, own), control, `${caller[0]}: ${shape}: aimed from another folder`);
        assert.deepEqual(await answer(world, caller, `GIT_WORK_TREE=${clone} gh issue comment 7 -b "${SAY}"`, own), control, `${caller[0]}: ${shape}: aimed by the work tree`);
      }
    }
  });

  test(`a private name in a gh send is not stopped from a clone with no way to the upstream (authority ${authority})`, async (t) => {
    const world = await upstreamWorld(t, { authority });
    const own = cloneOf(t, { origin: OWN_URL });
    for (const [shape, make] of Object.entries(UNRELATED_SHAPES)) {
      const clone = make(t);
      for (const caller of CLIENTS) {
        const plain = await answer(world, caller, `gh issue comment 7 -b "${SAY}"`, own);
        assert.equal(plain.r.includes(STOP), false, `${caller[0]}: the control from a plain clone`);
        assert.deepEqual(await answer(world, caller, `gh issue comment 7 -b "${SAY}"`, clone), plain, `${caller[0]}: ${shape}: from the clone`);
        assert.deepEqual(await answer(world, caller, `GIT_DIR=${clone}/.git gh issue comment 7 -b "${SAY}"`, own), plain, `${caller[0]}: ${shape}: aimed from another folder`);
      }
    }
  });
}
