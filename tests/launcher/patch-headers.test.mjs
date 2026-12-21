import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { payloadOf as ompPayloadOf } from "../../plugins/calmer/omp/calls.js";
import { normalizeCall } from "../../plugins/calmer/skills/calmer/scripts/clients/call.mjs";
import { ADAPTERS } from "../../plugins/calmer/skills/calmer/scripts/clients/detect.mjs";
import { UNREADABLE_PATH } from "../../plugins/calmer/skills/calmer/scripts/clients/edit-forms.mjs";
import { SESSION_A, allLocks, hookWorld, judgeCall, judgePayload } from "./lib/hook-world.mjs";

const CLIENT_NAMES = Object.freeze(["claude", "codex", "omp"]);
const TOOL = Object.freeze({ claude: "Edit", codex: "apply_patch", omp: "edit" });
const FIELD = Object.freeze({ claude: "command", codex: "command", omp: "input" });
const ASK = Object.freeze({ claude: "ask", codex: "deny", omp: "ask" });
const CODEX_BLANKS = Object.freeze([" ", "    ", "\t", "\v", "\f", "\r", "\u0085", "\u00a0", "\u2003", "\u3000"]);
const HUNK_BODY = "@@\n-x\n+y\n";
const FIND_BODY = "@@:find\nx\n@@:rep\ny\n";

async function guardedWorld(t) {
  const world = await hookWorld(t, { permissions: allLocks("never") });
  const account = join(world.env.base, "account");
  mkdirSync(account, { recursive: true });
  writeFileSync(join(account, ".calmer.configured"), `${world.env.home}\n`);
  return { ...world, account, ports: { account } };
}

const ompContext = (world) => ({ cwd: world.worktree, hasUI: true, sessionManager: { getSessionId: () => SESSION_A.id } });

function decide(world, client, text) {
  if (client === "omp") return judgePayload(world, "omp", ompPayloadOf({ toolName: "edit", toolCallId: "call-1", input: { input: text } }, ompContext(world)), world.ports);
  return judgeCall(world, client, { tool: TOOL[client], input: { [FIELD[client]]: text } }, { ports: world.ports });
}

const wrap = (...hunks) => `*** Begin Patch\n${hunks.join("")}*** End Patch\n`;
const hunk = (header) => `${header}\n${HUNK_BODY}`;
const DECOY = hunk("*** Update File: README.md");
const shellRcOf = (world) => join(world.account, ".zshenv");
const sourceOf = (world, name = "a.js") => join(world.worktree, "src", name);

async function assertEveryClient(world, text, expected, label) {
  for (const client of CLIENT_NAMES) {
    const answer = await decide(world, client, text);
    assert.equal(answer.d, expected === "ask" ? ASK[client] : expected, `${client}: ${label}`);
  }
}

test("a Codex patch header that Codex trims is read behind each blank that Codex trims, beside a normal hunk", async (t) => {
  const world = await guardedWorld(t);
  const file = shellRcOf(world);
  for (const blank of CODEX_BLANKS) {
    const shown = JSON.stringify(blank);
    for (const verb of ["Add", "Update", "Delete"]) {
      await assertEveryClient(world, wrap(hunk(`${blank}*** ${verb} File: ${file}`), DECOY), "ask", `${shown} ${verb}`);
      await assertEveryClient(world, wrap(DECOY, hunk(`${blank}*** ${verb} File: ${file}`)), "ask", `${shown} ${verb} second`);
    }
    await assertEveryClient(world, wrap(hunk(`*** Update File: ${sourceOf(world)}\n${blank}*** Move to: ${file}`), DECOY), "ask", `${shown} Move to`);
  }
});

test("a header behind a byte-order mark is read as the header of its file, as the trim of a JavaScript tool reads it", async (t) => {
  const world = await guardedWorld(t);
  const header = `\ufeff*** Update File: ${shellRcOf(world)}`;
  await assertEveryClient(world, wrap(hunk(header), DECOY), "ask", "byte-order mark");
});

test("a header with a Codex or OMP spelling of the protected file in its case, spacing or tail is read as that file", async (t) => {
  const world = await guardedWorld(t);
  const file = shellRcOf(world);
  const spellings = [`*** update file: ${file}`, `*** UPDATE FILE: ${file}`, `***  Update  File : ${file}`, `*** Update File:${file}`, `*** Update File: ${file}   `, `*** Update File:   ${file}`, `*** Update File: ${file} all`, `*** Edit File: ${file}`, `*** Delete File: "${file}"`];
  for (const header of spellings) await assertEveryClient(world, wrap(hunk(header), DECOY), "ask", header);
});

test("a path with a carriage return or a line separator inside it is judged as the line is written", async (t) => {
  const world = await guardedWorld(t);
  for (const separator of ["\r", "\u2028", "\u2029"]) {
    const header = `*** Add File: ${join(world.account, "d")}${separator}/../.zshenv`;
    await assertEveryClient(world, wrap(hunk(header), DECOY), "ask", JSON.stringify(separator));
  }
});

test("a header line whose path cannot be read holds the whole call, beside any number of normal hunks", async (t) => {
  const world = await guardedWorld(t);
  const ordinary = hunk(`*** Update File: ${sourceOf(world)}`);
  const headers = ["*** Update File:", "*** Update File:   ", "*** Add File:", "*** Delete File:", "*** Move to:", "*** Update File", "*** update file:", "*** Edit File:", "\t*** Delete File:", "\u3000*** Update File:", "@@:open ", "[#ab12]", "[]", "[ ]"];
  for (const header of headers) {
    await assertEveryClient(world, wrap(ordinary, hunk(header), DECOY), "ask", JSON.stringify(header));
    await assertEveryClient(world, `${header}\n${FIND_BODY}${ordinary}`, "ask", `alone ${JSON.stringify(header)}`);
  }
});

test("an edit in the historical Edit File form is judged on its file, with or without a comment line in its body", async (t) => {
  const world = await guardedWorld(t);
  const file = shellRcOf(world);
  const forms = [
    `*** Edit File: ${file}\n${FIND_BODY}`,
    `*** Edit File: ${file}\n@@:find\nx\n@@:rep\n# managed by tool\n`,
    `*** Begin Patch\n*** Edit File: ${file}\n@@:find\nx\n@@:rep\n# managed by tool\n*** End Patch\n`,
    `*** edit file: ${file}\n@@:find\nx\n@@:rep\n# managed by tool\n`,
    `*** Edit File: ${file} all\n*** Find all\nx\n*** Replace\n# managed by tool\n`,
    `*** Edit File: ${sourceOf(world)}\n${FIND_BODY}*** Edit File: ${file}\n${FIND_BODY}# managed by tool\n`,
    `# managed by tool\n*** Edit File: ${file}\n${FIND_BODY}`,
  ];
  for (const [index, form] of forms.entries()) await assertEveryClient(world, form, "ask", `form ${index}`);
});

test("a hashline edit is judged on its file for a lowercase, a mixed case, a missing or a spaced tag, with a comment line in its body", async (t) => {
  const world = await guardedWorld(t);
  const file = shellRcOf(world);
  const other = sourceOf(world);
  const forms = [
    `[${file}#ab12]\n1:ab|x\n# managed by tool\n`,
    `[${file}#Ab12]\nPUT 1.=1:\n+x\n# managed by tool\n`,
    `[${file}]\nPUT 1.=1:\n+x\n# managed by tool\n`,
    `[ ${file} #ab12]\nPUT 1.=1:\n+x\n# managed by tool\n`,
    `  [${file}#ab12]\nPUT 1.=1:\n+x\n# managed by tool\n`,
    `[${other}#ab12]\nPUT 1.=1:\n+x\n  MV ${file}\n# managed by tool\n`,
    `[${other}#AB12]\nPUT 1.=1:\n+x\n[${file}#ab12]\nPUT 1.=1:\n+y\n# managed by tool\n`,
  ];
  for (const [index, form] of forms.entries()) await assertEveryClient(world, form, "ask", `form ${index}`);
});

test("a comment line never stands in for a header, so an edit with no header that can be read is still asked about", async (t) => {
  const world = await guardedWorld(t);
  for (const text of ["plain text\n# note about the change\n", "@@:open \n# note\n", "*** Edit File:\n@@:find\nx\n@@:rep\n# note\n", `[${sourceOf(world)}#AB12]\nPUT 1.=1:\n+x\n[#AB12]\n# note\n`]) {
    await assertEveryClient(world, text, "ask", JSON.stringify(text));
  }
});

test("an edit of an ordinary file stays allowed in each of these forms, with indented headers and comment lines", async (t) => {
  const world = await guardedWorld(t);
  const ordinary = sourceOf(world);
  const forms = [
    wrap(DECOY, hunk(`\t*** Update File: ${ordinary}`)),
    wrap(hunk(`\u3000*** Add File: ${ordinary}`), hunk(`*** Update File: ${sourceOf(world, "b.js")}\n\t*** Move to: ${sourceOf(world, "c.js")}`)),
    `*** Edit File: ${ordinary}\n@@:find\nx\n@@:rep\n# managed by tool\n`,
    `*** Edit File: ${ordinary} all\n*** Find all\nx\n*** Replace\ny\n`,
    `[${ordinary}#ab12]\nPUT 1.=1:\n+x\n# managed by tool\n`,
    `[${ordinary}]\nPUT 1.=1:\n+x\n`,
    `# ${ordinary}\nChange x to y\n`,
    `@@:open ${ordinary}\n@@:find\nx\n@@:rep\n# managed by tool\n`,
  ];
  for (const [index, form] of forms.entries()) await assertEveryClient(world, form, "allow", `form ${index}`);
});

test("the paths of a call list the header paths in the spelling that the tool resolves, and an unreadable path next to them", () => {
  const pathsOf = (client, tool, input) => normalizeCall(ADAPTERS[client], { tool_name: tool, tool_input: input, cwd: "/w" }).paths;
  const edit = pathsOf("omp", "edit", { input: "*** Edit File: /tmp/a all\n[/tmp/b#ab12]\n" });
  for (const path of ["/tmp/a", "/tmp/a all", "/tmp/b"]) assert.ok(edit.includes(path), `${path} is not in ${JSON.stringify(edit)}`);
  assert.ok(!edit.includes("/tmp/b#ab12"));
  const indented = pathsOf("codex", "apply_patch", { command: wrap(hunk("  *** Update File: /tmp/a"), DECOY) });
  assert.deepEqual(indented.filter((path) => path !== UNREADABLE_PATH).sort(), ["/tmp/a", "README.md"]);
  assert.ok(!indented.includes(UNREADABLE_PATH));
  const held = pathsOf("codex", "apply_patch", { command: wrap(hunk("*** Update File:"), DECOY) });
  assert.deepEqual([...held].sort(), [UNREADABLE_PATH, "README.md"].sort());
});

test("a path that ends at a carriage return or a line separator is judged to that end as well", async (t) => {
  const world = await guardedWorld(t);
  for (const separator of ["\r", "\u2028", "\u2029"]) {
    const header = `*** Add File: ${shellRcOf(world)}${separator}tail`;
    await assertEveryClient(world, wrap(hunk(header), DECOY), "ask", JSON.stringify(separator));
  }
});
