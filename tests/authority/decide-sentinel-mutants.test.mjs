import assert from "node:assert/strict";
import { after, test } from "node:test";
import { buildHome } from "./lib/home-kit.mjs";
import { CLIENTS, REPO_STATES, buildLayers, failuresOf, fileProbes, shellProbes } from "./lib/sentinel-probes.mjs";
import { stageAuthority } from "./lib/stage-kit.mjs";

const home = buildHome();
after(() => home.remove());

const LEAN_STATES = [REPO_STATES[0], REPO_STATES[3]];
const ROW_FILE = "rows-file-tools.mjs";
const edit = (file, from, to) => [{ file, from, to }];

const MUTANTS = [
  { name: "the always-deny row of a file tool only asks", edits: edit(ROW_FILE, '? { decision: "deny", rule: RULE', '? { decision: "ask", rule: RULE') },
  { name: "the always-deny row of a file tool passes", edits: edit(ROW_FILE, "(writesProtectedFile(unit, context) ? {", "(false ? {") },
  { name: "the file-tool row does not know apply_patch", edits: edit("file-tools.mjs", '"notebookedit", "apply_patch"]', '"notebookedit"]') },
  { name: "the decide table has no file-tool row, so the sentinel row matches shell forms only", edits: edit("decide.mjs", "[deny, fileTools, lock, ask, ref, sentinel]", "[deny, lock, ask, ref, sentinel]") },
  { name: "the protected verdict lets a file tool write the sentinel with an ask", edits: edit("protected.mjs", 'new Set(["sentinel", "switch-file"])', 'new Set(["switch-file"])') },
  { name: "the protected verdict lets a file tool write the switch file with an ask", edits: edit("protected.mjs", 'new Set(["sentinel", "switch-file"])', 'new Set(["sentinel"])') },
  { name: "a shell write of the switch file only asks", edits: edit("protected-segment.mjs", 'new Set(["sentinel", "switch-file"])', 'new Set(["sentinel"])') },
  { name: "a shell write of the sentinel only asks", edits: edit("protected-segment.mjs", 'new Set(["sentinel", "switch-file"])', 'new Set(["switch-file"])') },
  { name: "a call that moves, removes or replaces the state folder as a whole only asks", edits: edit("protected-segment.mjs", ' || (match.id === "state-folder" && item.removes)', "") },
  { name: "a remover no longer marks its operands as removed, so the state folder is only asked", edits: edit("protected-write.mjs", "change(words, () => true, false, true)", "change(words, () => true, false)") },
  { name: "the source of a move no longer counts as removed, so the state folder is only asked", edits: edit("protected-write.mjs", "sources.map((word) => operandItem(word, true, true))", "sources.map((word) => operandItem(word, true))") },
  { name: "a call that writes a file below the state folder is denied instead of asked", edits: edit("protected-segment.mjs", 'const isDeniedWrite = (match, item) => isExactMatch(match) || match.id === "home-ancestors" || (match.id === "state-folder" && item.removes);', "const isDeniedWrite = () => true;") },
  { name: "calmer config guard on is denied by the calmer row", edits: edit("rows-deny-calmer.mjs", 'pathOf(command)[0] === "secrets" && pathOf(command)[1] === "allow"', 'pathOf(command)[0] === "config"') },
];

const PROBES = () => [...fileProbes(home), ...shellProbes()];

test("M160: the staged copy of the authority folder with no mutation passes every probe, so a failure below is the mutation", async () => {
  const staged = stageAuthority([]);
  try {
    assert.deepEqual(await failuresOf({ home, layers: await buildLayers(staged.load), probes: PROBES(), clients: CLIENTS, states: LEAN_STATES }), []);
  } finally {
    staged.remove();
  }
});

for (const mutant of MUTANTS) {
  test(`M160: ${mutant.name}`, async () => {
    const staged = stageAuthority(mutant.edits);
    try {
      const failures = await failuresOf({ home, layers: await buildLayers(staged.load), probes: PROBES(), clients: CLIENTS, states: LEAN_STATES });
      assert.ok(failures.length > 0, `no probe failed for the mutant: ${mutant.name}`);
    } finally {
      staged.remove();
    }
  });
}
