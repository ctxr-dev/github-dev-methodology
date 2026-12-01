import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { SCRIPTS } from "./lib/paths.mjs";

const FILES = [
  join(SCRIPTS, "core/context/pack.mjs"),
  join(SCRIPTS, "commands/status.mjs"),
  join(SCRIPTS, "commands/split.mjs"),
  join(SCRIPTS, "core/doctor-checks/status-context-split.mjs"),
  ...readdirSync(join(SCRIPTS, "core/status")).map((name) => join(SCRIPTS, "core/status", name)),
];
const READ_ONLY = [/node:child_process/, /\.\.\/exec\.mjs/, /fs-atomic/, /\bwriteFile(?:Sync)?\b/, /\bappendFile(?:Sync)?\b/, /\bmkdir(?:Sync)?\b/, /\brename(?:Sync)?\b/, /\bunlink(?:Sync)?\b/, /\brm(?:Sync)?\(/, /\bcreateWriteStream\b/];
const IMPORT_ZONES = [/from "\.\.\/(?:\.\.\/)?providers\//, /from "\.\.\/(?:\.\.\/)?clients\//];

test("C123: status, split and the pack run nothing and write nothing, so a ticket line cannot become a command or a file", () => {
  for (const file of FILES) {
    const source = readFileSync(file, "utf8");
    for (const pattern of READ_ONLY) assert.equal(pattern.test(source), false, `${file} matches ${pattern}`);
  }
});

test("these files import no provider and no client, and no file is longer than 300 lines", () => {
  for (const file of FILES) {
    const source = readFileSync(file, "utf8");
    for (const pattern of IMPORT_ZONES) assert.equal(pattern.test(source), false, `${file} matches ${pattern}`);
    assert.ok(source.split("\n").length <= 300, file);
  }
});
