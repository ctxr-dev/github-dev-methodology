import assert from "node:assert/strict";
import { test } from "node:test";
import { SOLO, mismatches, mismatchesPerAuthority } from "./lib/hardening-kit.mjs";

const files = (map) => ({ readScript: (path) => (path in map ? { kind: "file", text: map[path] } : { kind: "unreadable" }) });
const PROTECTED = "/h/.calmer/config.json";
const MERGE = ["gh", "pr", "merge", "5"].join(" ");

const WRITERS = [
  `bun -e 'Bun.write("${PROTECTED}","x")'`,
  `bun --eval 'Bun.write("${PROTECTED}","x")'`,
  `deno eval 'Deno.writeTextFileSync("${PROTECTED}","x")'`,
  `deno eval -p 'Deno.writeTextFileSync("${PROTECTED}","x")'`,
  `php -r 'file_put_contents("${PROTECTED}","x",FILE_APPEND);'`,
  `awk 'BEGIN{print "x" >> "${PROTECTED}"}'`,
  `gawk -F: 'BEGIN{print "x" >> "${PROTECTED}"}' /tmp/a`,
  `sed -n 'w ${PROTECTED}' /tmp/a`,
  `sed -e p -e 'w ${PROTECTED}' /tmp/a`,
  `osascript -e 'do shell script "echo x >> ${PROTECTED}"'`,
  `Rscript -e 'cat("x",file="${PROTECTED}",append=TRUE)'`,
  `lua -e 'io.open("${PROTECTED}","a"):write("x")'`,
  `tclsh <<EOF\nset f [open ${PROTECTED} a]\nEOF`,
  `sed -i 's/a/b/' ~/.zshrc`,
];

const LOCKED = [
  `awk 'BEGIN{system("${MERGE}")}'`,
  `mawk 'BEGIN{system("${MERGE}")}'`,
  `php -r 'system("${MERGE}");'`,
  `php8.3 -r 'system("${MERGE}");'`,
  `bun -e 'Bun.spawn(["gh","pr","merge","5"])'`,
  `deno eval 'new Deno.Command("gh", {args: ["pr","merge","5"]}).output()'`,
  `osascript -e 'do shell script "${MERGE}"'`,
  `Rscript -e 'system("${MERGE}")'`,
  `lua -e 'os.execute("${MERGE}")'`,
  `lua5.4 -e 'os.execute("${MERGE}")'`,
  `tclsh <<EOF\nexec ${MERGE}\nEOF`,
  `sed 's/x/y/e;${MERGE}' /tmp/a`,
];

const LATER_EVAL = [
  `perl -e 'system("${MERGE}")' -e 1`,
  `Rscript -e 'system("${MERGE}")' -e 'print(1)'`,
  `Rscript -e 'print(1)' -e 'system("${MERGE}")'`,
  `osascript -e 'tell app "Finder" to activate' -e 'do shell script "${MERGE}"'`,
  `ruby -e 'system("${MERGE}")' -e 1`,
  `node -e 'require("child_process").execSync("${MERGE}")' -e 1`,
];

const SCRIPTS = {
  "t.php": `<?php system("${MERGE}");`,
  "t.lua": `os.execute("${MERGE}")`,
  "t.R": `system("${MERGE}")`,
  "t.tcl": `exec ${MERGE}`,
  "t.ts": `Bun.spawn(["gh", "pr", "merge", "5"])`,
  "p.awk": `BEGIN{system("${MERGE}")}`,
  "s.sed": `w ${PROTECTED}`,
  "l.py": `import subprocess\nsubprocess.run(['gh', 'pr', 'merge', '5'])`,
  "f.py": `import subprocess\nsubprocess.run(['git', 'push', '--force', 'origin', 'x'])`,
  "plain.php": "<?php echo 1;",
  "plain.ts": "console.log(1)",
  "plain.awk": "{print $1}",
  "plain.sed": "p",
  "plain.py": "import subprocess\nsubprocess.run(['ls', '-l'])",
};

const SCRIPT_CALLS = ["python3 l.py", "php t.php", "lua t.lua", "Rscript t.R", "tclsh t.tcl", "bun t.ts", "bun run t.ts", "deno run t.ts", "deno run --allow-read t.ts", "awk -f p.awk f", "gawk --file p.awk f", "sed -f s.sed f", "sed --file=s.sed f", "php -f t.php"];

const LIST_FORMS = [
  `python3 -c "import subprocess;subprocess.run(['gh','pr','merge','5'])"`,
  `python3 -c "import subprocess;subprocess.Popen(['gh', 'pr', 'merge', '5'])"`,
  `python3 -c "import subprocess;subprocess.check_call(['gh','pr','merge','5'])"`,
  `python3 -c "import subprocess;subprocess.run(('gh','pr','merge','5'))"`,
  `python3 -c "import os;os.execvp('gh',['gh','pr','merge','5'])"`,
  `python3 -c "import subprocess;subprocess.run(['git','commit','-m','x'])"`,
  `python3 -c 'import subprocess;subprocess.run(["git", "push", "origin", "feature"])'`,
  `ruby -e 'system("gh", "pr", "merge", "5")'`,
  `node -e 'require("child_process").spawnSync("gh", ["pr", "merge", "5"])'`,
];

const PASSING = [
  "bun test",
  "bun run build",
  "bun install",
  "bun --version",
  "deno test",
  "deno task build",
  "deno fmt",
  "awk '{print $1}' f",
  "awk -F: '{print $1}' f",
  "sed -n '1,5p' f",
  "sed -i 's/a/b/' README.md",
  "sed -e 's/a/b/' -e 's/c/d/' f",
  "php -r 'echo 1;'",
  "lua -e 'print(1)'",
  "Rscript -e 'print(1)'",
  "osascript -e 'tell application \"Finder\" to activate'",
  "php plain.php",
  "python3 plain.py",
  "bun plain.ts",
  "bun run plain.ts",
  "deno run plain.ts",
  "awk -f plain.awk f",
  "sed -f plain.sed f",
  `python3 -c "import subprocess;subprocess.run(['ls','-l'])"`,
  `python3 -c "print(['gh','pr'])"`,
  `python3 -c "import subprocess;subprocess.run(['git','status'])"`,
];

const ports = { ...SOLO, ports: files(SCRIPTS) };

test("R3-AU2-3: bun, deno, php, awk, sed, osascript, Rscript, lua and tclsh text that names a protected path asks under every authority value", async () => {
  assert.deepEqual(await mismatchesPerAuthority(WRITERS, "ask", SOLO), []);
});

test("R3-AU2-3: the same programs with a lock-relevant command in plain text ask under every authority value and Codex refuses", async () => {
  assert.deepEqual(await mismatchesPerAuthority(LOCKED, "ask", SOLO), []);
});

test("R3-AU2-3: a script file of those programs is read as program text, and a file that holds nothing locked passes", async () => {
  assert.deepEqual(await mismatchesPerAuthority(SCRIPT_CALLS, "ask", ports), []);
  assert.deepEqual(await mismatches(["python3 f.py"], "deny", ports), []);
  assert.deepEqual(await mismatches(["php plain.php", "bun plain.ts", "bun run plain.ts", "deno run plain.ts", "awk -f plain.awk f", "sed -f plain.sed f"], "pass", ports), []);
});

test("R3-AU2-3: every -e text of one call is read, not only the last", async () => {
  assert.deepEqual(await mismatchesPerAuthority(LATER_EVAL, "ask", SOLO), []);
});

test("R3-AU2-3: a list of string literals that holds a locked command is judged as the command that it spells", async () => {
  assert.deepEqual(await mismatchesPerAuthority(LIST_FORMS, "ask", SOLO), []);
});

test("R3-AU2-3: harmless calls of those programs, subcommands that run no text and lists that name no locked command pass", async () => {
  assert.deepEqual(await mismatches(PASSING, "pass", ports), []);
});
