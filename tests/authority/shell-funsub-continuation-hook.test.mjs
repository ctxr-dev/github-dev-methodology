import assert from "node:assert/strict";
import { test } from "node:test";
import { allowed, ranBy, spawnedAllowed, unrun, withPush } from "./lib/spy-denied-kit.mjs";

const BS = "\\\n";

const FORMS = {
  "a continuation after the opener": `echo \${${BS} @; }`,
  "a continuation and a tab": `echo \${${BS}\t@; }`,
  "a continuation before the pipe marker": `echo \${${BS}| @; }`,
  "two continuations after the opener": `echo \${${BS}${BS} @; }`,
  "a continuation after the opener in double quotes": `echo "\${${BS} @; }"`,
  "a continuation after the opener in an assignment": `x=\${${BS} @; }`,
  "a continuation between the dollar and the brace in double quotes": `echo "$${BS}{ @; }"`,
  "two continuations between the dollar and the brace in double quotes": `echo "$${BS}{${BS} @; }"`,
  "a continuation before the brace and the pipe marker in double quotes": `echo "$${BS}{|@; }"`,
  "a continuation between the dollar and the brace in an assignment": `x="$${BS}{ @; }"`,
  "a continuation before the pipe marker in double quotes": `echo "\${${BS}| @; }"`,
  "two continuations before the pipe marker": `echo \${${BS}${BS}| @; }`,
  "a continuation and a newline": `echo \${${BS}\n@; }`,
  "a continuation and a blank line": `echo \${${BS}\n @; }`,
  "a funsub with a continuation inside a command substitution": `echo $(echo \${${BS} @; })`,
  "a funsub with a continuation inside a quoted command substitution": `echo "$(echo \${${BS} @; })"`,
  "a funsub with a continuation inside a heredoc body": `cat <<EOF\n\${${BS} @; }\nEOF`,
  "a funsub with a continuation inside a funsub": `echo \${${BS} echo \${${BS} @; }; }`,
  "a funsub with a continuation inside an old arithmetic bracket": `echo $[ \${${BS} @; } ]`,
  "a funsub with a continuation inside an arithmetic expansion": `echo $(( \${${BS} @; } ))`,
  "a funsub with a continuation inside an arithmetic command": `(( x = \${${BS} @; } ))`,
  "a funsub with a continuation inside a subscript": `let 'a[\${${BS} @; }]=1'`,
  "a funsub with a continuation inside a backtick substitution": `echo \`echo \${${BS} @; }\``,
  "a funsub with a continuation inside eval": `eval 'echo \${${BS} @; }'`,
  "a funsub with a continuation inside bash -c": `bash -c 'echo \${${BS} @; }'`,
  "a continuation and a blank before the command": `echo \${${BS} ${BS}@; }`,
  "a continuation, the pipe marker and a continuation": `echo \${${BS}|${BS}@; }`,
  "the pipe marker and a continuation": `echo \${|${BS}@; }`,
  "a continuation between the dollar and the brace inside a funsub": `echo \${ echo $${BS}{ @; }; }`,
  "a continuation between the dollar and the brace in a heredoc body": `cat <<EOF\n$${BS}{ @; }\nEOF`,
  "two continuations between the dollar and the brace": `echo $${BS}${BS}{ @; }`,
  "a continuation between the dollar and the brace": `echo $${BS}{ @; }`,
  "a continuation between the dollar and the brace and the pipe marker": `echo $${BS}{|@; }`,
};

const REAL = Object.fromEntries(Object.entries(FORMS).map(([name, form]) => [name, withPush(form)]).filter(([, form]) => ranBy(form).length > 0));

test("the table keeps the forms a real shell runs", () => {
  assert.ok(Object.keys(REAL).length >= 25, `only ${Object.keys(REAL).length} forms run in a real shell`);
  assert.deepEqual(unrun({ plain: withPush("echo ${ @; }") }), []);
});

test("a function substitution whose opener is split by a continuation is judged on claude, codex and omp", async (t) => {
  assert.deepEqual(await allowed(t, REAL), []);
});

test("a split function substitution is judged by the spawned hook of every client", async (t) => {
  const picked = Object.fromEntries(["a continuation after the opener", "a continuation before the pipe marker in double quotes", "a funsub with a continuation inside a command substitution"].map((name) => [name, REAL[name]]));
  assert.deepEqual(await spawnedAllowed(t, picked), []);
});

test("a split parameter expansion that is not a function substitution stays allowed", async (t) => {
  const plain = { "a continuation inside a parameter": `echo \${${BS}HOME}`, "a continuation after the opener of a quoted text": `echo '\${${BS} @; }'`, "an escaped dollar": `echo \\\${${BS}HOME}` };
  const found = await allowed(t, Object.fromEntries(Object.entries(plain).map(([name, form]) => [name, withPush(form)])));
  assert.equal(found.length, 3 * 3);
});

test("a substitution inside a parameter expansion with a split opener is judged", async (t) => {
  const forms = {
    "a split opener in a word": `echo \${${BS}x:-$(@)}`,
    "a split opener in double quotes": `echo "\${${BS}x:-$(@)}"`,
    "a split opener in double quotes with backticks": `echo "$${BS}{x:-\`@\`}"`,
    "a split opener after the dollar in a word": `echo $${BS}{x:-$(@)}`,
    "a split opener in an assignment": `x=$${BS}{y:-$(@)}`,
    "a split opener in a here-document": `cat <<EOF\n$${BS}{x:-$(@)}\nEOF`,
  };
  const real = Object.fromEntries(Object.entries(forms).map(([name, form]) => [name, withPush(form)]).filter(([, form]) => ranBy(form).length > 0));
  assert.ok(Object.keys(real).length >= 4);
  assert.deepEqual(await allowed(t, real), []);
});
