import { join } from "node:path";
import { loadSeams } from "./seams.mjs";

const [scripts, home] = process.argv.slice(2);
const { load, masker } = await loadSeams(scripts);
const { writeSwitch } = await load("core/switch.mjs");
const { createFsAtomic, loadSinks } = await load("core/fs-atomic.mjs");
const atomic = createFsAtomic({ sinks: loadSinks(join(scripts, "..", "assets", "sinks")), masker });
const next = await writeSwitch({ home, kind: "secrets", action: "off", duration: "1h", atomic, ancestor: null, isTerminal: true });
process.stdout.write(`${next.secrets.until}\n`);
