import { existsSync } from "node:fs";
import { writeSection } from "../tools/gate/record.mjs";

const [cwd, commit, state, section, barrier] = process.argv.slice(2);
process.stdout.write("ready\n");
while (!existsSync(barrier)) {
  continue;
}
writeSection({ cwd, commit, state, section, entries: [{ name: section, total: 1, failed: 0, skipped: 0 }], env: {} });
process.stdout.write(`ok ${section}\n`);
