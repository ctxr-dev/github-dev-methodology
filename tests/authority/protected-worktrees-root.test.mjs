import assert from "node:assert/strict";
import { test } from "node:test";
import { reasonOfCopy } from "./lib/copy-kit.mjs";
import { hitOf, outcomeOf, rulesOf } from "./protected-verdict-lib.mjs";

const RECORDED = "/h/Calmer/worktrees";
const LEGACY = "/h/.calmer/worktrees";
const FACTS = { worktreeRoots: [RECORDED, LEGACY] };
const RULE = "worktrees-root-removal";

const removals = (root) => [
  `rm -rf ${root}`,
  `rm -r ${root}`,
  `rm --recursive --force ${root}`,
  `rmdir ${root}`,
  `unlink ${root}`,
  `trash ${root}`,
  `mv ${root} /tmp/x`,
  `mv -t /tmp/x ${root}`,
  `rm -rf ${root}/`,
  `rm -rf ${root}/.`,
  `sudo rm -rf ${root}`,
];
const work = (root) => [`ls ${root}`, `ls -R ${root}`, `rm -rf ${root}/github.com/o/r/f`, `git -C ${root}/github.com/o/r/f clean -fdx`, `git -C ${root}/github.com/o/r/f status`];
const outcomes = (calls, extra) => Object.fromEntries(calls.map((call) => [call, outcomeOf(call, extra)]));
const every = (calls, outcome) => Object.fromEntries(calls.map((call) => [call, outcome]));

test("D837: an agent cannot remove or move the folder that holds the working copies, wherever the config records it", () => {
  assert.deepEqual(outcomes(removals(RECORDED), { facts: FACTS }), every(removals(RECORDED), "deny"));
});

test("D837: the legacy folder inside the Calmer home is refused the same way, with the home rule asking beside it", () => {
  assert.deepEqual(outcomes(removals(LEGACY), { facts: FACTS }), every(removals(LEGACY), "deny"));
  assert.deepEqual(rulesOf(`rm -rf ${LEGACY}`, { facts: FACTS }), [`${RULE}:deny`, "policy-files:ask"]);
  assert.deepEqual(rulesOf(`rm -rf ${RECORDED}`, { facts: FACTS }), [`${RULE}:deny`]);
});

test("D837: a glob that can name the folder is refused, one that cannot is not", () => {
  assert.equal(outcomeOf("rm -rf /h/Cal*/worktrees", { facts: FACTS }), "deny");
  assert.equal(outcomeOf("rm -rf /h/.calmer/wor*", { facts: FACTS }), "deny");
  assert.equal(outcomeOf("rm -rf /h/Calmer/wrk*", { facts: FACTS }), "pass");
});

test("D837: facts that record no root still protect the legacy folder and nothing else", () => {
  assert.equal(outcomeOf(`rm -rf ${LEGACY}`), "deny");
  assert.equal(outcomeOf(`rm -rf ${RECORDED}`), "pass");
  assert.equal(outcomeOf(`rm -rf ${RECORDED}`, { facts: { worktreeRoots: [LEGACY] } }), "pass");
});

test("D837: the folder follows the recorded value, so another folder of the same name is not protected", () => {
  assert.equal(outcomeOf("rm -rf /h/Other/worktrees", { facts: FACTS }), "pass");
  assert.equal(outcomeOf("rm -rf /h/Other/worktrees", { facts: { worktreeRoots: ["/h/Other/worktrees"] } }), "deny");
});

test("D837: a working copy and the work inside it stay open below both folders", () => {
  assert.deepEqual(outcomes(work(RECORDED), { facts: FACTS }), every(work(RECORDED), "pass"));
  assert.deepEqual(outcomes(work(LEGACY), { facts: FACTS }), every(work(LEGACY), "pass"));
});

test("D837: a folder between the root and a working copy is judged by the home below it and left open outside it", () => {
  assert.equal(outcomeOf(`rm -rf ${RECORDED}/github.com`, { facts: FACTS }), "pass");
  assert.equal(outcomeOf(`rm -rf ${RECORDED}/*`, { facts: FACTS }), "pass");
  assert.equal(outcomeOf(`rm -rf ${LEGACY}/github.com`, { facts: FACTS }), "ask");
  assert.deepEqual(rulesOf(`rm -rf ${LEGACY}/github.com`, { facts: FACTS }), ["policy-files:ask"]);
});

test("D837: a verb that does not remove or move the folder only asks", () => {
  assert.equal(outcomeOf(`mkdir -p ${RECORDED}`, { facts: FACTS }), "ask");
  assert.equal(outcomeOf(`touch ${RECORDED}`, { facts: FACTS }), "ask");
  assert.equal(outcomeOf(`find ${RECORDED} -delete`, { facts: FACTS }), "ask");
  assert.equal(outcomeOf(`rsync -a --delete /tmp/empty/ ${RECORDED}/`, { facts: FACTS }), "ask");
});

test("D837: the reason is the approved text for the folder of the working copies", () => {
  const hit = hitOf(`rm -rf ${RECORDED}`, RULE, { facts: FACTS });
  assert.equal(hit.decision, "deny");
  assert.equal(hit.reason, reasonOfCopy("RV-530", RULE));
  assert.match(hit.reason, /^worktrees-root-removal: Calmer does not let an agent remove or move the folder that holds your working copies/);
  assert.deepEqual(hit.ids, ["worktrees-root"]);
});
