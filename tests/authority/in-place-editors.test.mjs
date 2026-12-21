import assert from "node:assert/strict";
import { test } from "node:test";
import { inPlaceOperands } from "../../plugins/calmer/skills/calmer/scripts/core/authority/in-place-editors.mjs";

const operands = (name, ...values) => inPlaceOperands(name, values.map((value) => ({ value })));

test("sed edits in place with -i, a cluster that holds i, a suffix, an abbreviated or a full long option, and every word that is not an option is an operand", () => {
  for (const option of ["-i", "-i.bak", "-Ei", "-ni", "-ni.bak", "-i''", "--in-place", "--in-place=.bak", "--in-pl", "--i"]) {
    for (const name of ["sed", "gsed"]) assert.deepEqual(operands(name, option, "s/a/b/", "f.sh"), ["s/a/b/", "f.sh"], `${name} ${option}`);
  }
  assert.deepEqual(operands("sed", "-i", "", "s/a/b/", "f.sh"), ["", "s/a/b/", "f.sh"]);
  assert.deepEqual(operands("sed", "-n", "-e", "p", "-i", "f.sh"), ["p", "f.sh"]);
});

test("sed does not edit in place without the option, and a letter that opens an argument ends the cluster", () => {
  for (const option of ["-n", "-E", "-s", "--silent", "--separate", "--expression=s/a/b/", "--regexp-extended", "-e", "-ei", "-fi", "-l5i", "--"]) {
    assert.deepEqual(operands("sed", option, "s/a/b/", "f.sh"), [], option);
  }
  assert.deepEqual(operands("sed", "p", "f.sh"), []);
  assert.deepEqual(operands("sed"), []);
});

test("perl and ruby edit in place with -i in a cluster, and a letter that opens an argument ends the cluster", () => {
  for (const name of ["perl", "ruby"]) {
    for (const option of ["-i", "-i.bak", "-pi", "-lpi", "-ni.bak", "-0777pi"]) assert.deepEqual(operands(name, option, "-e", "s/a/b/", "f.sh"), ["s/a/b/", "f.sh"], `${name} ${option}`);
    for (const option of ["-Mstrict", "-e", "-ne", "-ei", "-Ilib", "-xi", "-p", "-l", "--version"]) assert.deepEqual(operands(name, option, "s/a/b/", "f.sh"), [], `${name} ${option}`);
  }
  assert.deepEqual(operands("perl", "-p", "-i", "-e", "s/a/b/", "f.sh"), ["s/a/b/", "f.sh"]);
});

test("awk and gawk edit in place with the inplace library, however it is spelled", () => {
  for (const name of ["awk", "gawk"]) {
    assert.deepEqual(operands(name, "-i", "inplace", "{print}", "f.sh"), ["inplace", "{print}", "f.sh"], name);
    assert.deepEqual(operands(name, "-iinplace", "{print}", "f.sh"), ["{print}", "f.sh"], name);
    assert.deepEqual(operands(name, "--include=inplace", "{print}", "f.sh"), ["{print}", "f.sh"], name);
    assert.deepEqual(operands(name, "--include", "inplace", "{print}", "f.sh"), ["inplace", "{print}", "f.sh"], name);
    assert.deepEqual(operands(name, "-i", "other", "{print}", "f.sh"), [], name);
    assert.deepEqual(operands(name, "{print}", "f.sh"), [], name);
  }
});

test("a program that is not an in-place editor has no operands, whatever its options are", () => {
  for (const name of ["cat", "grep", "python3", "node", "sort", "ls", undefined]) assert.deepEqual(operands(name, "-i", "x", "f.sh"), [], String(name));
});
