import assert from "node:assert/strict";

export const answers = (...pairs) => JSON.stringify({ answers: pairs.map(([question, option, text]) => ({ question, ...(text === undefined ? { option } : { text }) })) });

export function ok(result, what = "the command") {
  assert.equal(result.status, 0, `${what} exited ${result.status}\nstdout: ${result.stdout}\nstderr: ${result.stderr}`);
  return result;
}

export function exits(result, status, what = "the command") {
  assert.equal(result.status, status, `${what} exited ${result.status}, expected ${status}\nstdout: ${result.stdout}\nstderr: ${result.stderr}`);
  return result;
}

export function explained(world, key, cwd) {
  const result = ok(world.calmer(["config", "explain", key], { cwd }), `config explain ${key}`);
  const match = /^(\S+) = (.*) \(source: (\w+)\)$/m.exec(result.stdout);
  assert.ok(match, `config explain ${key} printed no value line:\n${result.stdout}`);
  return { value: match[2], source: match[3] };
}

export function previewId(result) {
  const match = /(?:--apply |\*\*Preview )([0-9a-f]{16})/.exec(result.stdout);
  assert.ok(match, `no preview id in:\n${result.stdout}`);
  return match[1];
}
