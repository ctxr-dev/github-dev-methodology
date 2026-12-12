import assert from "node:assert/strict";
import { test } from "node:test";
import { unwrap } from "../../plugins/calmer/skills/calmer/scripts/core/authority/unwrap.mjs";

const PUSH = "git push origin feat/x";
const last = (result) => result.units.at(-1);
const codes = (result) => result.unresolved.map((entry) => entry.code);

test("R4-AU-1: eval drops one leading pair of dashes and joins the rest like the shell does", () => {
  for (const text of [`eval -- ${PUSH}`, `eval -- '${PUSH}'`, `builtin eval -- ${PUSH}`, `command eval -- ${PUSH}`]) {
    const result = unwrap(text);
    assert.equal(last(result).text, PUSH, text);
    assert.equal(last(result).via, "eval", text);
    assert.deepEqual(codes(result), [], text);
  }
  assert.equal(last(unwrap(`eval -- -- ${PUSH}`)).text, `-- ${PUSH}`);
  assert.equal(unwrap("eval --").units.length, 1);
  assert.equal(unwrap("eval").units.length, 1);
});

const ABBREVIATED = [
  "timeout --sig KILL 5",
  "timeout --k 3 5",
  "timeout --pre --fore --verb 5",
  "time --for %e",
  "time --out /dev/null",
  "nice --adj 5",
  "sudo --us root",
  "sudo --gr staff",
  "sudo --pro x --non",
  "sudo --com 5s",
  "xargs --max-a 1",
  "xargs --max-p 4",
  "xargs --arg-f /dev/null",
  "xargs --del ,",
  "stdbuf --inp 0 --out L --err 0",
  "ionice --classd 7",
  "ionice --pgi 1",
  "taskset --cpu-l 0,1",
  "flock --tim 5 /tmp/lock",
  "flock --wa 5 /tmp/lock",
  "flock --nonb /tmp/lock",
  "flock --conf 3 /tmp/lock",
  "setsid --fo",
  "env --unse A",
  "env --chd /tmp",
];

test("R4-AU-2: an abbreviated long option of a wrapper is the option that it abbreviates", () => {
  for (const head of ABBREVIATED) {
    const result = unwrap(`${head} ${PUSH}`);
    assert.equal(last(result).text, PUSH, head);
    assert.deepEqual(codes(result), [], head);
  }
});

const UNKNOWN = [
  "timeout --bogus 5",
  "timeout --ver 5",
  "time --ver",
  "nice --bogus 5",
  "sudo --bogus",
  "sudo --ch /tmp",
  "sudo --no",
  "xargs --bogus",
  "xargs --max",
  "stdbuf --bogus",
  "ionice --cla 3",
  "taskset --bogus 1",
  "flock --c /tmp/lock",
  "flock --no /tmp/lock",
  "setsid --bogus",
  "env --bogus",
  "command --bogus",
  "builtin --bogus",
  "exec --bogus",
  "doas --bogus",
  "caffeinate --bogus",
  "nohup --bogus",
  "unbuffer --bogus",
  "busybox --bogus",
];

test("R4-AU-2: a long option that is neither a name nor a unique prefix is unresolved", () => {
  for (const head of UNKNOWN) {
    const result = unwrap(`${head} ${PUSH}`);
    assert.deepEqual(codes(result), ["unparsable"], head);
    assert.equal(result.unresolved[0].detail.includes("push"), true, head);
  }
});

test("R4-AU-2: the full names, the short options, the numbers and the dashes of a wrapper stay plain", () => {
  const plain = [
    "timeout 5",
    "timeout --signal=KILL --kill-after 3 --foreground --preserve-status --verbose 5",
    "timeout -s KILL -k 3 -f -p -v 5",
    "nice -n 5",
    "nice -10",
    "nice --adjustment=5",
    "nice --5",
    "nice -+5",
    "sudo -n -u root -E",
    "sudo --user=root --preserve-env=PATH --non-interactive",
    "xargs -n1 -P 4 -0 -r",
    "xargs --max-args=1 --null --no-run-if-empty --replace",
    "flock --shared --nonblock --timeout 5 /tmp/lock",
    "flock --nb --wait 5 --close --no-fork --verbose /tmp/lock",
    "flock -n /tmp/lock",
    "stdbuf -oL --error=0",
    "ionice -c 3 --class 2",
    "setsid --ctty --fork --wait",
    "taskset -c 0,1",
    "env --ignore-environment --null --debug",
    "time -p",
    "time --portability --append --verbose --quiet",
    "command -p",
    "exec -a name",
    "nohup",
    "caffeinate -i -t 60",
    "doas -u root",
  ];
  for (const head of plain) {
    const result = unwrap(`${head} ${PUSH}`);
    assert.equal(last(result).text, PUSH, head);
    assert.deepEqual(codes(result), [], head);
  }
});

test("R4-AU-2: two dashes end the options of a wrapper and the words after them are the command", () => {
  for (const head of ["timeout -- 5", "nice --", "sudo --", "xargs --", "env --"]) {
    const result = unwrap(`${head} ${PUSH}`);
    assert.equal(last(result).text, PUSH, head);
    assert.deepEqual(codes(result), [], head);
  }
});
