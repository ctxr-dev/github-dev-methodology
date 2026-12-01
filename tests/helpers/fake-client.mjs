import { CLIENT_FACTS } from "../../plugins/calmer/skills/calmer/scripts/core/ports.mjs";

export function createFakeClient({ id = "fake", like = "claude", ...overrides } = {}) {
  const facts = { ...CLIENT_FACTS[like], ...overrides };
  const reads = [];
  const adapter = {
    id,
    detect: () => id,
    version: () => facts.testedUpTo,
    floors: {},
    sessionStartShape: null,
    questionLimits: { textMax: facts.askTextMax, linesMax: facts.askLinesMax },
    facts,
    reads,
  };
  for (const name of ["denyForm", "shellKeepsCwd", "payloadCwdFollows"]) {
    Object.defineProperty(adapter, name, {
      enumerable: true,
      get() {
        reads.push(name);
        return facts[name];
      },
    });
  }
  return adapter;
}
