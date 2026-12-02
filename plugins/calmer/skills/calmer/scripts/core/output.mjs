import { writeSync } from "node:fs";

export const PROTO = 1;

export const EXIT = Object.freeze({
  ok: 0,
  error: 1,
  usage: 2,
  notReady: 3,
  needsUser: 4,
  conflict: 5,
  incompatible: 6,
  storeUnavailable: 7,
});

export const EXIT_MEANINGS = Object.freeze({
  0: "ok",
  1: "error",
  2: "usage or no repo",
  3: "not ready or blocked by a gate",
  4: "needs the user",
  5: "state conflict",
  6: "incompatible on-disk format",
  7: "store unavailable for writes",
});

export class MaskerMissingError extends Error {
  constructor() {
    super("calmer: the masker is not installed, so nothing can be printed");
    this.name = "MaskerMissingError";
  }
}

let installed = null;

export function installMasker(masker) {
  if (typeof masker?.mask !== "function") throw new TypeError("a masker must offer mask(text, opts)");
  installed = masker;
}

export function resetMasker() {
  installed = null;
}

export function currentMasker() {
  if (installed === null) throw new MaskerMissingError();
  return installed;
}

export function envelope({ ok, data = null, warnings = [], errors = [] }) {
  return { proto: PROTO, ok, data, warnings, errors };
}

export function failureEnvelope(message, extra = {}) {
  return envelope({ ok: false, errors: [{ message, ...extra }] });
}

export function checkEnvelope(value) {
  const problems = [];
  if (typeof value !== "object" || value === null || Array.isArray(value)) return ["the envelope must be an object"];
  const keys = Object.keys(value).sort().join(",");
  if (keys !== "data,errors,ok,proto,warnings") problems.push(`the envelope keys must be proto, ok, data, warnings, errors; found ${keys}`);
  if (value.proto !== PROTO) problems.push(`proto must be ${PROTO}`);
  if (typeof value.ok !== "boolean") problems.push("ok must be a boolean");
  if (!Array.isArray(value.warnings)) problems.push("warnings must be an array");
  if (!Array.isArray(value.errors)) problems.push("errors must be an array");
  if (value.ok === false && Array.isArray(value.errors) && value.errors.length === 0) problems.push("a failing envelope needs at least one error");
  if (value.ok === true && Array.isArray(value.errors) && value.errors.length > 0) problems.push("an ok envelope holds no errors");
  return problems;
}

function writeFully(fd, text) {
  const buffer = Buffer.from(text);
  let offset = 0;
  while (offset < buffer.length) {
    try {
      offset += writeSync(fd, buffer, offset);
    } catch (error) {
      if (error.code !== "EAGAIN") throw error;
    }
  }
}

const withNewline = (text) => (text.endsWith("\n") ? text : `${text}\n`);

async function emit(write, text, masker) {
  const active = masker ?? currentMasker();
  const masked = String(await active.mask(String(text)));
  write(withNewline(masked));
}

export function createOutput({ out = (text) => writeFully(1, text), err = (text) => writeFully(2, text), masker } = {}) {
  return Object.freeze({
    line: (text) => emit(out, text, masker),
    errorLine: (text) => emit(err, text, masker),
    json: (value) => emit(out, JSON.stringify(value), masker),
    lines: async (list) => {
      for (const text of list) await emit(out, text, masker);
    },
    fixedError: (literal) => err(withNewline(literal)),
  });
}

export const WITHHELD = "calmer: unexpected error (details withheld: the masker is not available)";

const always = (exit) => () => exit;
const ownExit = (error) => (Number.isInteger(error.exitCode) ? error.exitCode : EXIT.error);
const configExit = (error) => (error.kind === "usage" ? EXIT.usage : error.kind === "conflict" ? EXIT.conflict : EXIT.error);

export const USER_FACING_ERRORS = Object.freeze({
  ConfigError: configExit,
  ExecRefused: always(EXIT.error),
  SinkError: always(EXIT.error),
  IncompatibleFormat: ownExit,
  FilesystemRefused: always(EXIT.error),
  LeaseError: (error) => (Number.isInteger(error.exit) ? error.exit : EXIT.error),
  NamingError: always(EXIT.usage),
  ManifestError: always(EXIT.usage),
  MaskerMissingError: always(EXIT.error),
  ProfileError: always(EXIT.error),
  ResolveError: always(EXIT.error),
  RateLimited: ownExit,
  StoreUnavailable: ownExit,
  RequestFailed: ownExit,
  AllowError: always(EXIT.usage),
  SendRefused: always(EXIT.error),
  SwitchRefused: always(EXIT.usage),
  UnmappedValue: always(EXIT.error),
  MergeRefused: always(EXIT.error),
  ReviewRequestError: always(EXIT.error),
  SnapshotLimitError: always(EXIT.error),
  UpstreamRefused: always(EXIT.error),
});

const PREFIX = "calmer: ";

function userFacingFailure(value) {
  const exitOf = value instanceof Error && Object.hasOwn(USER_FACING_ERRORS, value.name) ? USER_FACING_ERRORS[value.name] : undefined;
  if (exitOf === undefined) return null;
  const message = value.message.startsWith(PREFIX) ? value.message : `${PREFIX}${value.message}`;
  return { message, exit: exitOf(value) };
}

function printWithheld(output) {
  try {
    output.fixedError(WITHHELD);
  } catch {
    return;
  }
}

export async function printThrown(value, output) {
  const known = userFacingFailure(value);
  const line = known === null ? `${PREFIX}unexpected error: ${value instanceof Error ? (value.stack ?? value.message) : String(value)}` : known.message;
  try {
    await output.errorLine(line);
  } catch {
    printWithheld(output);
  }
  return known === null ? EXIT.error : known.exit;
}
