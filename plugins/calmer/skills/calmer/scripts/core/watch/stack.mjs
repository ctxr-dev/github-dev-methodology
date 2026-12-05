export function placeOf(read) {
  if (read === undefined || read === null || read.stack === null) return null;
  return JSON.stringify([read.stack.number, read.stack.size, read.stack.base, read.entry?.position ?? null]);
}

export function placeText(read, number) {
  const { stack, entry } = read;
  const where = entry === null || entry === undefined ? `#${number} belongs to stack ${stack.number}` : `#${number} is entry ${entry.position} of ${stack.size} in stack ${stack.number}`;
  return `${where}, on ${stack.base}`;
}

export const lostText = (number) => `the stack could not be read, so the watch goes on without it (calmer stack status ${number} shows why)`;

export function pullReader(changeHost, ref) {
  let withStack = true;
  return async function read() {
    if (!withStack) return { snapshot: await changeHost.snapshot(ref), lost: null };
    try {
      return { snapshot: await changeHost.snapshot(ref, { stack: true }), lost: null };
    } catch (stackError) {
      const snapshot = await changeHost.snapshot(ref);
      withStack = false;
      return { snapshot, lost: stackError };
    }
  };
}
