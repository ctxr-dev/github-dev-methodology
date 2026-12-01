import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { loadSeams } from "./seams.mjs";

const [scripts, home, action, raw] = process.argv.slice(2);
const input = JSON.parse(raw);
const { load, masker } = await loadSeams(scripts);
const { createFsAtomic, loadSinks } = await load("core/fs-atomic.mjs");
const atomic = createFsAtomic({ sinks: loadSinks(join(scripts, "..", "assets", "sinks")), masker });

const BUNDLE_FACTS = Object.freeze({
  calmer: { version: "2.0.0", commit: null },
  client: { name: "claude", version: "2.1.150" },
  os: { platform: "darwin", release: "25.0.0", arch: "arm64" },
  node: "20.11.0",
  gh: "2.104.0",
  git: "2.45.0",
  drift: null,
});

const ACTIONS = {
  async "drift-state"() {
    const { stateFile } = await load("core/paths.mjs");
    const { emptyState } = await load("core/drift/state.mjs");
    const path = stateFile(home, "drift.json");
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify({ ...emptyState(), groups: input.groups }));
    return { path };
  },

  async allow() {
    const { addEntry, loadAllowlist, readBlockRecord } = await load("core/secrets/allow.mjs");
    const record = readBlockRecord({ home, atomic, id: input.id });
    const entry = await addEntry({ home, atomic, record });
    const list = loadAllowlist({ home });
    const asked = { rule: record.rule, value: input.value, repo: record.repo };
    return { id: entry.id, covers: list.covers({ ...asked, file: record.file }), elsewhere: list.covers({ ...asked, file: "docs/notes.md" }) };
  },

  async contribute() {
    const record = await load("core/contribute/record.mjs");
    const { buildBundle } = await load("core/contribute/bundle.mjs");
    const { id, secret } = input;
    const note = `the check failed after ${secret} was rotated`;
    const head = { v: record.RECORD_VERSION, id, key: id };
    await record.writeRecord({ atomic, home, record: { ...head, state: "started", mode: "pull", kind: "defect", note } });
    const bundle = buildBundle({ ...BUNDLE_FACTS, failing: { command: "calmer status", output: note } }, { who: {}, hide: [] });
    await record.writeBundle({ atomic, home, id, bundle });
    await record.writeProof({ atomic, home, id, proof: { steps: [{ name: "unit", output: note }] } });
    await record.writeStoredText({ atomic, home, id, text: { summary: "The check fails", output: note } });
    let refused = null;
    try {
      await record.writeRecord({ atomic, home, record: { ...head, branch: secret, note: "second write" } });
    } catch (error) {
      refused = String(error?.message ?? error);
    }
    return { dir: record.contribDir(home, id), refused };
  },
};

process.stdout.write(`${JSON.stringify(await ACTIONS[action]())}\n`);
await masker.close();
