export function fakeExec(table = {}) {
  const calls = [];
  return {
    calls,
    run(tool, args = [], options = {}) {
      const key = [tool, ...args].join(" ");
      calls.push({ key, options });
      const hit = table[key];
      if (hit === undefined) return { status: null, signal: null, stdout: "", stderr: "", error: Object.assign(new Error(`spawn ${tool} ENOENT`), { code: "ENOENT" }) };
      if (hit.throws !== undefined) throw hit.throws;
      if (hit.error !== undefined) return { status: null, signal: hit.signal ?? null, stdout: "", stderr: "", error: Object.assign(new Error(hit.error), { code: hit.error }) };
      return { status: hit.exit ?? 0, signal: null, stdout: hit.stdout ?? "", stderr: hit.stderr ?? "", error: null };
    },
  };
}

export class FakeRefused extends Error {
  constructor(message) {
    super(`calmer: ${message}`);
    this.name = "ExecRefused";
  }
}

export function fakeProbe(found, result) {
  const calls = [];
  return { row: found, calls, run: async (vars) => {
    calls.push(vars);
    return typeof result === "function" ? result(vars) : result;
  } };
}
