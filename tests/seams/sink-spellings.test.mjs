import assert from "node:assert/strict";
import { test } from "node:test";
import { SCRIPTS } from "../repo-rules/lib/files.mjs";
import { hasComputedImport } from "../repo-rules/lib/imports.mjs";
import { sinkViolations } from "../repo-rules/lib/sinks.mjs";

const at = (path) => `${SCRIPTS}/${path}`;
const check = (source, path = "core/x.mjs") => sinkViolations(new Map([[at(path), source]]), { hasComputedImport });
const ruleOf = (problems) => problems.map((line) => /\((\w+)\)$/.exec(line)?.[1]);

const FILE_WRITERS = [
  "writeFileSync", "writeFile", "appendFileSync", "appendFile", "createWriteStream", "copyFileSync", "copyFile", "cpSync", "cp", "renameSync", "rename",
  "rmSync", "rm", "rmdirSync", "rmdir", "unlinkSync", "unlink", "symlinkSync", "symlink", "linkSync", "link", "truncateSync", "truncate", "ftruncateSync",
  "ftruncate", "mkdirSync", "mkdir", "mkdtempSync", "mkdtemp", "open", "writeSync", "write", "writevSync", "writev", "chmodSync", "chmod",
  "fchmodSync", "fchmod", "lchmodSync", "chownSync", "chown", "fchownSync", "lchownSync", "utimesSync", "utimes", "futimesSync", "lutimesSync", "promises",
];

test("every file writer of the fs module fails when it is imported by name, and the call is not needed to see it", () => {
  for (const name of FILE_WRITERS) assert.deepEqual(ruleOf(check(`import { ${name} } from "node:fs";\n`)), ["files"], name);
});

test("a file writer that is called without an import, or imported under another name, fails", () => {
  for (const name of ["linkSync", "chmodSync", "mkdtempSync", "ftruncateSync"]) assert.deepEqual(ruleOf(check(`${name}(first, second);\n`)), ["files"], name);
  assert.deepEqual(ruleOf(check('import { writeFileSync as put } from "node:fs";\nput(path, text);\n')), ["files"]);
  assert.deepEqual(ruleOf(check('import { readFileSync, unlink as drop } from "node:fs";\ndrop(path, done);\n')), ["files"]);
});

test("a namespace or default import of the fs module fails, whatever the file does with it", () => {
  for (const head of ['import * as fs from "node:fs";', 'import fs from "node:fs";', 'import fs, { readFileSync } from "node:fs";', 'import * as nodeFs from "fs";']) {
    assert.deepEqual(ruleOf(check(`${head}\nnodeFs["unlink"](path);\n`)), ["files"], head);
  }
});

test("the promise module and a dynamic import of the fs module fail under the bare spelling too", () => {
  for (const source of ['import { readFile } from "node:fs/promises";\n', 'import { rm } from "fs/promises";\n', 'const fs = await import("node:fs");\n', "const fs = await import('fs');\n", 'import "node:fs/promises";\n']) {
    assert.deepEqual(ruleOf(check(source)), ["files"], source);
  }
});

test("a file that only reads, and a name that is only a word, pass", () => {
  assert.deepEqual(check('import { constants, existsSync, readFileSync, readdirSync, realpathSync, statSync, lstatSync, accessSync } from "node:fs";\n'), []);
  assert.deepEqual(check('import {\n  readSync,\n  statfsSync,\n} from "node:fs";\nconst open = () => 1;\nconst link = (text, url) => text + url;\nconst write = (kit) => kit;\nwrite(link(open(), 2));\n'), []);
  assert.deepEqual(check('const words = ["writeFile", "unlink", "chmod"];\n'), []);
});

test("openSync with the literal read flag passes, and every other way to open a file fails", () => {
  assert.deepEqual(check('import { closeSync, openSync, readSync } from "node:fs";\nconst fd = openSync(path, "r");\nreadSync(fd, buffer, 0, 8, 0);\ncloseSync(fd);\n'), []);
  assert.deepEqual(check('import { openSync } from "node:fs";\nconst fd = openSync(join(dir, "a.txt"), \'r\');\n'), []);
  for (const call of ['openSync(path, "w")', 'openSync(path, "r+")', 'openSync(path, "a")', "openSync(path, flags)", "openSync(path)", 'openSync(path, "r", 0o666)', 'openSync(path, "wx", 0o600)']) {
    assert.deepEqual(ruleOf(check(`import { openSync } from "node:fs";\nconst fd = ${call};\n`)), ["files"], call);
  }
  assert.deepEqual(ruleOf(check('import { openSync as open } from "node:fs";\nopen(path, "w");\n')), ["files"]);
});

test("every network module fails under the node: spelling and the bare one, in a static or a dynamic import", () => {
  for (const name of ["http", "https", "http2", "net", "tls", "dgram", "dns", "dns/promises"]) {
    for (const source of [`import x from "node:${name}";\n`, `import x from "${name}";\n`, `import { y } from '${name}';\n`, `const x = await import("${name}");\n`, `import "node:${name}";\n`]) {
      assert.deepEqual(ruleOf(check(source)), ["network"], source);
    }
  }
});

test("a word that names a network module but is not imported passes", () => {
  assert.deepEqual(check('const schemes = ["http", "https", "ssh"];\nconst kind = "net";\nconst host = "dns";\n'), []);
  assert.deepEqual(check('const url = "https://example.com";\n'), []);
});

test("the child, worker and stdio rules keep failing under the bare spelling", () => {
  assert.deepEqual(ruleOf(check('import { spawn } from "child_process";\n')), ["child"]);
  assert.deepEqual(ruleOf(check('import { Worker } from "worker_threads";\n')), ["worker"]);
  assert.deepEqual(ruleOf(check("process.stderr.write(text);\n")), ["stdio"]);
});

test("a seam is exempt from its own rule under every spelling", () => {
  assert.deepEqual(check('import * as fs from "node:fs";\nimport { rm } from "node:fs/promises";\n', "core/fs-atomic.mjs"), []);
  assert.deepEqual(check('import http from "http";\n', "core/request/transport.mjs"), []);
  assert.deepEqual(ruleOf(check('import * as fs from "node:fs";\n', "core/exec.mjs")), ["files"]);
});
