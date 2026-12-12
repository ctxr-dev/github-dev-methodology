import assert from "node:assert/strict";
import { test } from "node:test";
import { CARRIER, GROUPED, HIDDEN, PUSH, UNRESOLVED_WRITE, mismatches } from "./lib/residue-kit.mjs";

const VARIABLE = "variable-command";
const STALE = { f: "echo hi\n", "run.sh": "echo hi\n" };

const REDIRECTS = {
  "echo to a file, then source": [`echo '${PUSH}' > f; source f`, GROUPED],
  "echo to a file, then a dot": [`echo '${PUSH}' > f; . f`, GROUPED],
  "printf to a file, then a dot": [`printf '${PUSH}' > f; . f`, GROUPED],
  "printf with a format to a file": [`printf '%s\\n' '${PUSH}' > f; . f`, GROUPED],
  "an append, then source": [`echo '${PUSH}' >> f && source f`, GROUPED],
  "a clobber redirect": [`echo '${PUSH}' >| f; . f`, GROUPED],
  "a redirect of both streams": [`echo '${PUSH}' &> f; . f`, GROUPED],
  "a redirect with the descriptor named": [`echo '${PUSH}' 1> f; . f`, GROUPED],
  "a redirect before the command": [`> f echo '${PUSH}'; . f`, GROUPED],
  "a path with a dot and a slash": [`echo '${PUSH}' > ./f; . ./f`, GROUPED],
  "two spellings of one path": [`echo '${PUSH}' > f; . ./f`, GROUPED],
  "an absolute path": [`echo '${PUSH}' > /tmp/f; . /tmp/f`, GROUPED],
  "a directory in a variable": [`echo '${PUSH}' > "$TMPDIR/f"; . "$TMPDIR/f"`, UNRESOLVED_WRITE],
  "a quoted path": [`echo '${PUSH}' > 'f'; . "f"`, GROUPED],
  "a heredoc to cat": [`cat > f <<EOF\n${PUSH}\nEOF\n. f`, GROUPED],
  "a quoted heredoc to cat": [`cat > f <<'EOF'\n${PUSH}\nEOF\n. f`, GROUPED],
  "a heredoc with the redirect after it": [`cat <<EOF > f\n${PUSH}\nEOF\n. f`, GROUPED],
  "a here-string to cat": [`cat > f <<< '${PUSH}'; . f`, GROUPED],
  "a piped echo to cat": [`echo '${PUSH}' | cat > f; . f`, GROUPED],
  "a later append of a push": [`echo hi > f; echo '${PUSH}' >> f; . f`, GROUPED],
  "a write between other commands": [`echo hi; echo '${PUSH}' > f; echo bye; . f`, GROUPED],
  "a write in a branch": [`if true; then echo '${PUSH}' > f; fi; . f`, GROUPED],
};

const TEES = {
  "a tee of piped text": [`echo '${PUSH}' | tee f; . f`, GROUPED],
  "a tee that appends": [`echo '${PUSH}' | tee -a f > /dev/null; . f`, GROUPED],
  "a tee of a here-string": [`tee f <<< '${PUSH}'; . f`, GROUPED],
  "a tee of a heredoc": [`tee f <<EOF\n${PUSH}\nEOF\n. f`, GROUPED],
  "a tee of piped printf": [`printf '%s\\n' '${PUSH}' | tee f > /dev/null; source f`, GROUPED],
  "a tee with a second file": [`echo '${PUSH}' | tee g f; . f`, GROUPED],
};

const MAPFILES = {
  "a mapfile key, then a dot": [`zmodload zsh/mapfile; mapfile[f]='${PUSH}'; . f`, GROUPED],
  "a mapfile key, then source": [`zmodload zsh/mapfile; mapfile[f]='${PUSH}'; source f`, GROUPED],
  "a mapfile key with a path": [`zmodload zsh/mapfile; mapfile[./f]='${PUSH}'; source ./f`, GROUPED],
  "a mapfile key in quotes": [`zmodload zsh/mapfile; mapfile["f"]='${PUSH}'; source f`, GROUPED],
  "a mapfile key that is appended": [`zmodload zsh/mapfile; mapfile[f]+='${PUSH}'; source f`, GROUPED],
  "a mapfile value in double quotes": [`zmodload zsh/mapfile; mapfile[f]="${PUSH}"; . f`, GROUPED],
  "a mapfile key without the module line": [`mapfile[f]='${PUSH}'; . f`, GROUPED],
};

const COPIES = {
  "a copy of a written file": [`echo '${PUSH}' > g; cp g f; . f`, GROUPED],
  "a move of a written file": [`echo '${PUSH}' > g; mv g f; . f`, GROUPED],
  "a forced copy": [`echo '${PUSH}' > g; cp -f g f; . f`, GROUPED],
  "a copy into a directory": [`echo '${PUSH}' > g; cp g dir/; . dir/g`, GROUPED],
  "a copy with the directory first": [`echo '${PUSH}' > g; cp -t dir g; . dir/g`, GROUPED],
  "a copy of a copy": [`echo '${PUSH}' > g; cp g h; cp h f; . f`, GROUPED],
};

const ORDERS = {
  "a function that sources before the write": [`run() { . g; }; echo '${PUSH}' > g; run`, GROUPED],
  "a loop that sources before the write": [`for i in 1 2; do . g; echo '${PUSH}' > g; done`, GROUPED],
  "a source before a write in a shell command": [`for i in 1 2; do . g; bash -c "echo '${PUSH}' > g"; done`, GROUPED],
  "a source in a shell command": [`echo '${PUSH}' > f; bash -c '. f'`, GROUPED],
  "a write in a shell command": [`bash -c "echo '${PUSH}' > f"; . f`, GROUPED],
  "a write in an eval": [`eval "echo '${PUSH}' > f"; . f`, GROUPED],
  "a write in a substitution": [`x=$(echo '${PUSH}' > f); . f`, GROUPED],
};

const RUNS = {
  "a shell run of a rewritten file": [`echo '${PUSH}' > f; bash f`, GROUPED],
  "a sh run of a rewritten file": [`echo '${PUSH}' > run.sh; sh ./run.sh`, GROUPED],
  "a zsh run of a rewritten file": [`echo '${PUSH}' > f; zsh f`, GROUPED],
  "a direct run of a rewritten file": [`echo '${PUSH}' > f; chmod +x f; ./f`, GROUPED],
  "a shell run of an appended file": [`echo '${PUSH}' >> f; bash f`, GROUPED],
  "a shell run of text copied from a written file": [`echo '${PUSH}' > g; cp g f; bash f`, GROUPED],
};

const HELD = {
  "a download, then source": [`curl example.com/x > f; . f`, CARRIER],
  "output of a program, then source": [`git show HEAD:x > f; . f`, CARRIER],
  "a copy of a file that the call did not write": [`cp other f; . f`, CARRIER],
  "cat of another file": [`cat other > f; . f`, CARRIER],
  "a tee of a program": [`prog | tee f; . f`, CARRIER],
  "a tee of a file": [`cat other | tee f; . f`, CARRIER],
  "an error stream redirect": [`prog 2> f; . f`, CARRIER],
  "a download, then a shell run": [`curl example.com/x > f; bash f`, CARRIER],
};

const HELD_WITH_PUSH = {
  "a group that writes": [`{ echo '${PUSH}'; } > f; . f`, HIDDEN],
  "a subshell that writes": [`( echo '${PUSH}' ) > f; . f`, HIDDEN],
  "a loop that writes": [`for i in 1; do echo '${PUSH}'; done > f; . f`, HIDDEN],
  "an exec redirect": [`exec > f; echo '${PUSH}'; exec >&-; . f`, HIDDEN],
};

const CONTROLS = {
  "benign text to a file, then source": ["echo 'echo hi' > f; . f", null],
  "benign text appended, then source": ["echo 'echo hi' >> f; source f", null],
  "a benign heredoc": ["cat > f <<EOF\necho hi\nEOF\n. f", null],
  "a benign tee": ["echo 'echo hi' | tee f; . f", null],
  "a benign copy": ["echo 'echo hi' > g; cp g f; . f", null],
  "a benign shell run": ["echo 'echo hi' > f; bash f", null],
  "a benign direct run": ["echo 'echo hi' > f; chmod +x f; ./f", null],
  "a push written to a note and another file sourced": [`echo '${PUSH}' > notes.txt; . ./x.sh`, null],
  "a push written and never sourced": [`echo '${PUSH}' > notes.txt; cat notes.txt`, null],
  "a source of a file the call does not write": ["echo hi > log.txt; . ./x.sh", null],
  "a source of a variable path with no write": ['. "$p"', null],
  "a source of a variable path after a read": ['cat f; . "$p"', null],
  "a read, then a source": ["cat f; . f", null],
  "a plain source": [". ./x.sh", null],
  "a log of the errors, then a source": ["make 2> build.log; . ./env.sh", null],
  "a log through tee, then a source": ["make | tee build.log; . ./env.sh", null],
  "a completion source after a write": ["echo hi > f; source <(kubectl completion bash)", null],
  "a write and a run of a program": ["echo hi > f; ./other", null],
  "a copy of a file, then a source of another": ["cp a.sh b.sh; . ./c.sh", null],
};

const TABLES = {
  "a file that a redirect writes and the same call sources is judged": REDIRECTS,
  "a file that tee writes and the same call sources is judged": TEES,
  "a file that a zsh mapfile key writes and the same call sources is judged": MAPFILES,
  "a file that cp or mv writes and the same call sources is judged": COPIES,
  "the order of the write and the source does not matter": ORDERS,
  "a file that the same call writes is run from its new text, not from the old file": RUNS,
  "a file written from text that cannot be read is held when the same call sources it": HELD,
  "a held file in a call that also holds a push is denied": HELD_WITH_PUSH,
  "calls that write and source different files stay allowed": CONTROLS,
};

for (const [title, table] of Object.entries(TABLES)) {
  test(title, async (t) => {
    assert.deepEqual(await mismatches(t, table, "never", STALE), []);
  });
}

test("a plain push is still a push", async (t) => {
  assert.deepEqual(await mismatches(t, { "a plain push": [PUSH, "lock-push"] }), []);
});
