export const EXIT = Object.freeze({ ok: 0, failed: 1, notReady: 3, ownerOnly: 4, usage: 64 });

export class GateError extends Error {
  constructor(message, code = EXIT.failed) {
    super(message);
    this.name = "GateError";
    this.code = code;
  }
}

export function exitCodeOf(error) {
  return error instanceof GateError ? error.code : EXIT.failed;
}
