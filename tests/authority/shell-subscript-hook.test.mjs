import assert from "node:assert/strict";
import { test } from "node:test";
import { allowed, ranBy, spawnedAllowed, unrun, withPush } from "./lib/spy-denied-kit.mjs";

const quote = (text) => (text.includes("'") ? `"${text.replace(/[$"`\\]/g, "\\$&")}"` : `'${text}'`);

const CARRIERS = {
  let: (s) => `let ${s}`,
  "let with an assignment": (s) => `let ${s}=1`,
  read: (s) => `read ${s} <<< x`,
  "an integer variable": (s) => `declare -i n; n=${s}`,
  "an arithmetic command": (s) => `x=${s}; (( x ))`,
  "printf -v": (s) => `printf -v ${s} x`,
  "a double bracket variable test": (s) => `[[ -v ${s} ]]`,
  "test -v": (s) => `test -v ${s}`,
};

const SUBSCRIPTS = {
  "a nested subscript before a command substitution": "a[b[1]$(@)]",
  "a nested subscript before a backtick substitution": "a[b[1]`@`]",
  "a nested subscript and a sum with a command substitution": "a[b[1]+$(@)]",
  "a nested subscript and a sum with a backtick substitution": "a[b[1]+`@`]",
  "a doubly nested subscript with a command substitution": "a[b[c[1]]$(@)]",
  "a doubly nested subscript with a backtick substitution": "a[b[c[1]]`@`]",
  "a double-quoted bracket before a command substitution": 'a["]"$(@)]',
  "a double-quoted bracket before a backtick substitution": 'a["]"`@`]',
  "an escaped bracket before a command substitution": "a[\\]$(@)]",
  "an escaped bracket before a backtick substitution": "a[\\]`@`]",
  "a single-quoted bracket before a command substitution": "a[']'$(@)]",
  "a single-quoted bracket before a backtick substitution": "a[']'`@`]",
  "a single-quoted command substitution": "a['$(@)']",
  "a single-quoted command substitution and a bracket": "a['$(@)]']",
  "an escaped bracket in a nested subscript": "a[b[\\]$(@)]",
  "a brace group holding a bracket before a command substitution": "a[${y:-]}$(@)]",
  "a function substitution in a subscript": "a[${ @; }]",
  "a function substitution after a nested subscript": "a[b[1]${ @; }]",
};

const FORMS = Object.fromEntries(
  Object.entries(CARRIERS).flatMap(([carrier, wrap]) => Object.entries(SUBSCRIPTS).map(([name, subscript]) => [`${carrier} with ${name}`, wrap(quote(withPush(subscript)))])),
);

const FORCED_DOUBLE = {
  "an escaped double quote around a bracket, read": 'read "a[\\"]\\"\\$(@)]" <<< x',
  "an escaped double quote around a bracket, let": 'let "a[\\"]\\"\\`@\\`]"',
  "an escaped double quote around a bracket, printf -v": 'printf -v "a[\\"]\\"\\`@\\`]" x',
};

const RUNNING = { ...FORMS, ...Object.fromEntries(Object.entries(FORCED_DOUBLE).map(([name, form]) => [name, withPush(form)])) };

const REAL = Object.fromEntries(Object.entries(RUNNING).filter(([, form]) => ranBy(form).length > 0));

test("the table keeps every form that some installed shell really runs", () => {
  assert.ok(Object.keys(REAL).length >= 120, `only ${Object.keys(REAL).length} forms run in a real shell`);
  assert.deepEqual(unrun({ "a nested subscript before a command substitution, let": withPush("let 'a[b[1]$(@)]'") }), []);
});

test("a command substitution inside a nested, quoted or escaped subscript is judged on claude, codex and omp", async (t) => {
  assert.deepEqual(await allowed(t, REAL), []);
});

test("a nested subscript and a quoted bracket stay judged by the spawned hook of every client", async (t) => {
  const picked = Object.fromEntries(
    ["let with a nested subscript before a command substitution", "read with a double-quoted bracket before a backtick substitution", "test -v with an escaped bracket before a command substitution"].map((name) => [name, REAL[name]]),
  );
  assert.deepEqual(await spawnedAllowed(t, picked), []);
});

test("balanced subscripts that hold no substitution stay allowed", async (t) => {
  const plain = {
    "a nested subscript": "let 'a[b[1]]=2'",
    "a quoted bracket": "let 'a[\"]\"]=2'",
    "a nested subscript read": "read 'a[b[1]]' <<< x",
    "a substitution outside the subscript": "let 'a[1]'; echo $(date)",
    "a quoted text with brackets": "echo 'a[1] b[2]'",
  };
  assert.deepEqual(await allowed(t, plain), Object.keys(plain).flatMap((name) => ["claude", "codex", "omp"].map((client) => `${client}: ${name}`)));
});
