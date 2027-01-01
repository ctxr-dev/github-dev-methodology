import { isShellName, readInterpreter, readShell } from "./interpreters.mjs";
import { shippedTables } from "./option-tables.mjs";
import { holdsSubscriptVariable } from "./arith-subscript.mjs";
import { computedCarrierSites, looksLikePowerShellScript, powerShellActions, powerShellKind, scriptBlocks, withoutPlainVariable } from "./powershell.mjs";
import { residueOf } from "./residue.mjs";
import { SCAN_STEP_LIMIT, isScanLimit, withScanBudget } from "./scan-budget.mjs";
import { arithmeticSubstitutions } from "./scan.mjs";
import { wordsOf } from "./segments.mjs";
import { aliasValues, subscriptSubstitutions, trapActions, zshFlagEvaluates } from "./shell-hidden.mjs";
import { tokenize } from "./tokenize.mjs";
import { WRAPPERS, unwrapWords } from "./wrappers.mjs";
import { carriedStdin } from "./stdin-source.mjs";
import { assignedTexts, builtinActions, isStringBuiltin } from "./string-builtins.mjs";
import { fileState, noteWrites, settleReads, watchRead } from "./written-files.mjs";

export const MAX_DEPTH = 8;
export const MAX_SCRIPT_BYTES = 1048576;

const rawOf = (words) => words.map((word) => word.raw).join(" ");
const joined = (...pieces) => pieces.filter((piece) => piece !== "").join(" ");
const plainText = (kind, flavor) => kind === "interpreter-text" || (kind === "script-text" && flavor === "interpreter");

export function parseAliasListing(listing, tool) {
  const aliases = new Map();
  for (const line of String(listing).split("\n")) {
    const match = tool === "git" ? /^alias\.(\S+)\s+(.*)$/.exec(line) : /^(\S+?):?\s+(.+)$/.exec(line);
    if (match !== null) aliases.set(match[1].toLowerCase(), match[2].trim().replace(/^'(.*)'$/s, (_, inner) => inner.replace(/''/g, "'")));
  }
  return aliases;
}

function expandGhAlias(expansion, args) {
  const used = new Set();
  const replaced = expansion.replace(/\$(\d+)/g, (_, digits) => {
    const index = Number(digits) - 1;
    used.add(index);
    return args[index]?.raw ?? "";
  });
  return joined(replaced, rawOf(args.filter((_, index) => !used.has(index))));
}

function record(state, entry, call) {
  const unit = { id: state.units.length, depth: entry.depth, via: entry.via, parent: entry.parent, kind: entry.kind, text: entry.text, call, wrapper: entry.wrapper ?? null, source: entry.source ?? null, flavor: entry.flavor ?? null, assigned: entry.assigned ?? [], stdinSource: entry.stdinSource ?? null };
  state.units.push(unit);
  return unit;
}

function unresolved(state, unit, code, detail, conditional = false) {
  const key = `${unit.id}:${code}:${conditional}`;
  const details = state.seenUnresolved.get(key) ?? new Set();
  if (details.has(detail)) return;
  state.seenUnresolved.set(key, details.add(detail));
  state.unresolved.push({ code, unit: unit.id, depth: unit.depth, via: unit.via, detail, conditional });
}

const child = (unit, kind, via, text, extra = {}) => ({ kind, via, text, depth: unit.depth + 1, parent: unit.id, assigned: unit.assigned, stdinSource: unit.stdinSource ?? null, ...extra });

function stdinOf(segment, inherited) {
  const heredoc = segment.redirects.find((redirect) => redirect.heredoc !== null && (redirect.fd === null || redirect.fd === "0"));
  if (heredoc !== undefined) return { kind: "heredoc", text: heredoc.heredoc.body };
  const here = segment.redirects.find((redirect) => redirect.op === "<<<" && redirect.target !== null);
  if (here !== undefined) return { kind: "herestring", text: here.target.value };
  return inherited;
}

const pipedFrom = (segments, index) => (index > 0 && (segments[index].before === "|" || segments[index].before === "|&") ? segments[index - 1] : null);

function visit(state, entry) {
  if (entry.depth > MAX_DEPTH) {
    unresolved(state, { id: entry.parent, depth: entry.depth, via: entry.via }, "depth-exceeded", entry.text);
    return;
  }
  const plain = plainText(entry.kind, entry.flavor);
  const call = plain ? null : tokenize(entry.text, state.tables);
  const unit = record(state, entry, call);
  if (call === null) return;
  noteWrites(state, call);
  for (const heredoc of call.heredocs) for (const sub of heredoc.subs) visitSub(state, unit, sub);
  for (const sub of call.arithmetic) visitSub(state, unit, sub);
  if (call.unbalanced) unresolved(state, unit, "unparsable", entry.text, true);
  const blocks = scriptBlocks(call);
  call.segments.forEach((segment, index) => visitSegment(state, unit, withoutPlainVariable(unit, segment, blocks), entry.stdin ?? null, pipedFrom(call.segments, index)));
  const residue = residueOf(call);
  for (const sub of residue.subs) visitSub(state, unit, sub);
  for (const detail of residue.holds) unresolved(state, unit, "unresolved-carrier", detail);
  for (const body of assignedTexts(call.text)) visit(state, child(unit, "inner", "functions", body));
  for (const block of blocks) visit(state, child(unit, "inner", "script block", block.text, { flavor: "powershell" }));
  for (const site of computedCarrierSites(call)) unresolved(state, unit, "unresolved-carrier", site, false);
}

function visitSub(state, unit, sub, nesting = 0) {
  if (sub.unsure) unresolved(state, unit, "unparsable", unit.text, true);
  if (sub.kind === "arith") {
    if (holdsSubscriptVariable(sub.text)) unresolved(state, unit, "unresolved-carrier", sub.text);
    const nested = arithmeticSubstitutions(sub.text);
    if (nesting >= MAX_DEPTH && nested.length > 0) return unresolved(state, unit, "unparsable", unit.text, true);
    for (const inner of nested) visitSub(state, unit, inner, nesting + 1);
    return;
  }
  visit(state, child(unit, "inner", sub.kind, sub.text));
}

function visitSegment(state, unit, segment, inherited, previous = null) {
  if (segment.variableCommand) unresolved(state, unit, "variable-command", segment.program.word.raw);
  if (segment.evaluates) unresolved(state, unit, "unparsable", unit.text, true);
  for (const word of wordsOf(segment)) {
    for (const sub of [...word.subs, ...subscriptSubstitutions(word)]) visitSub(state, unit, sub);
    if (zshFlagEvaluates(word)) unresolved(state, unit, "unparsable", unit.text, true);
  }
  if (segment.program === null || segment.program.dynamic) return;
  const name = segment.program.name;
  const stdin = stdinOf(segment, inherited);
  const scope = { ...unit, assigned: [...unit.assigned, ...segment.vars.map((variable) => variable.raw)], stdinSource: carriedStdin(segment, previous, unit.stdinSource ?? null) };
  for (const command of segment.commands) resolveAlias(state, unit, command);
  if (WRAPPERS.has(name)) visitWrapper(state, scope, segment, name, stdin);
  else if (name === "trap") visitStrings(state, unit, name, trapActions(segment), stdin);
  else if (name === "alias") visitStrings(state, unit, name, aliasValues(segment), stdin);
  else if (isShellName(name)) visitShell(state, scope, segment, name, stdin);
  else if (isStringBuiltin(name)) visitBuiltin(state, unit, segment, name, stdin, previous);
  else if (name === "find" || name === "gfind") visitFind(state, scope, segment, stdin);
  else if (powerShellKind(name) !== null) visitPowerShell(state, unit, segment, name, stdin);
  else if (readInterpreter(name, []) !== null && !segment.commands.some((command) => command.tool === "calmer")) visitInterpreter(state, unit, segment, name, stdin);
  else if (segment.words[0].value.includes("/")) watchRead(state, unit, segment.words[0], "shell", name);
}

function visitEvalText(state, unit, name, words, stdin) {
  const text = words.map((word) => word.value).join(" ");
  if (text !== "") visit(state, child(unit, "inner", "eval", text, { wrapper: { name, options: [] }, stdin }));
}

function visitWrapper(state, unit, segment, name, stdin) {
  if (name === "eval") {
    const operands = segment.words.slice(1);
    return visitEvalText(state, unit, name, operands[0]?.value === "--" ? operands.slice(1) : operands, stdin);
  }
  const out = unwrapWords(name, segment.words);
  if (name === "zpty") return visitEvalText(state, unit, name, out.inner, stdin);
  const wrapper = { name, options: out.options };
  if (out.deep) unresolved(state, unit, "depth-exceeded", rawOf(segment.words));
  if (out.unknownOption) unresolved(state, unit, "unparsable", rawOf(segment.words), true);
  if (out.split !== null) visit(state, child(unit, "inner", `${name} -S`, joined(out.split.text, rawOf(out.inner)), { wrapper, stdin }));
  else if (out.inner.length > 0) visit(state, child(unit, "inner", name, rawOf(out.inner), { wrapper, stdin }));
  for (const alternative of out.alternatives ?? []) visit(state, child(unit, "inner", name, rawOf(alternative), { wrapper, stdin }));
}

function visitBuiltin(state, unit, segment, name, stdin, previous) {
  if ((name === "source" || name === ".") && segment.words[1] !== undefined) watchRead(state, unit, segment.words[1], "shell", name);
  for (const action of builtinActions(name, segment, { stdin, previous })) {
    if (action.type === "text") visit(state, child(unit, "inner", action.via, action.text, { stdin }));
    else unresolved(state, unit, action.code, action.detail);
  }
}

function visitStrings(state, unit, name, texts, stdin) {
  for (const text of texts) visit(state, child(unit, "inner", name, text, { stdin }));
}

const FIND_EXEC = new Set(["-exec", "-execdir", "-ok", "-okdir"]);

function execClauses(words) {
  const clauses = [];
  let clause = null;
  for (const word of words.slice(1)) {
    if (clause === null) {
      if (FIND_EXEC.has(word.value)) clause = [];
    } else if (word.value === ";" || (word.value === "+" && clause.at(-1)?.value === "{}")) {
      clauses.push(clause);
      clause = null;
    } else clause.push(word);
  }
  if (clause !== null) clauses.push(clause);
  return clauses.filter((entry) => entry.length > 0);
}

function visitFind(state, unit, segment, stdin) {
  const wrapper = { name: "find", options: [] };
  for (const clause of execClauses(segment.words)) visit(state, child(unit, "inner", "find -exec", rawOf(clause), { wrapper, stdin }));
}

function visitShell(state, unit, segment, name, stdin) {
  const read = readShell(segment.words.slice(1));
  if (read.command) {
    if (read.text !== null) visit(state, child(unit, "inner", `${name} -c`, read.text.value, { stdin }));
  } else if (read.stdin) {
    if (stdin !== null) visit(state, child(unit, "inner", `${name} stdin`, stdin.text));
  } else if (read.script !== null) visitScript(state, unit, read.script, "shell", name);
}

function visitPowerShell(state, unit, segment, name, stdin) {
  const context = { stdin, piped: segment.before === "|" || segment.before === "|&", source: unit.call.text, end: segment.end };
  for (const action of powerShellActions(powerShellKind(name), name, segment.words.slice(1), context)) {
    if (action.type === "text") visit(state, child(unit, "inner", action.via, action.text, { stdin, flavor: action.powershell ? "powershell" : null }));
    else if (action.type === "script") visitScript(state, unit, action.word, "powershell", action.name);
    else if (action.type === "file-or-text") visitPositional(state, unit, action, stdin);
    else unresolved(state, unit, action.code, action.detail, action.conditional);
  }
}

function visitPositional(state, unit, action, stdin) {
  const word = action.word;
  const dynamic = word.expands || word.quotedVariable;
  const read = dynamic ? null : state.ports.readScript?.(word.value, state.ports.cwd ?? null);
  if (dynamic || read?.kind === "file" || looksLikePowerShellScript(word.value)) visitScript(state, unit, word, "powershell", action.name);
  else visit(state, child(unit, "inner", action.via, action.text, { stdin }));
}

function visitInterpreter(state, unit, segment, name, stdin) {
  const read = readInterpreter(name, segment.words.slice(1));
  if (read.evalText !== null) visit(state, child(unit, "interpreter-text", `${name} ${read.evalFlag}`, read.evalText.text));
  else if (read.testRunner || read.module !== null) return;
  for (const word of read.scripts) visitScript(state, unit, word, "interpreter", name);
  if (read.evalText === null && read.scripts.length === 0 && read.stdin && stdin !== null) visit(state, child(unit, "interpreter-text", `${name} stdin`, stdin.text));
}

function visitScript(state, unit, word, flavor, name) {
  if (word.flags.glob || word.value === "." || word.value === "..") return;
  if (word.expands || word.quotedVariable) {
    unresolved(state, unit, "unresolved-carrier", word.raw);
    return;
  }
  const read = state.ports.readScript?.(word.value, state.ports.cwd ?? null) ?? { kind: "unreadable" };
  watchRead(state, unit, word, flavor, name);
  if (read.kind !== "file" || Buffer.byteLength(read.text) > MAX_SCRIPT_BYTES) {
    unresolved(state, unit, "unresolved-carrier", word.value);
    return;
  }
  visit(state, child(unit, "script-text", `${name} ${word.value}`, read.text, { flavor, source: word.value }));
}

function resolveAlias(state, unit, command) {
  if (command.speculative) return;
  if (command.tool === "git" && command.verb !== null && !command.verbUnreadable && !command.builtin && !command.known) resolveGitAlias(state, unit, command);
  if (command.tool === "gh" && command.topLevelUnknown && !command.unknownVerb.unreadable) resolveGhAlias(state, unit, command);
}

function resolveGitAlias(state, unit, command) {
  const listing = state.ports.readGitAliases?.(command.global.dirs.map((word) => word.value)) ?? null;
  if (listing === null) return unresolved(state, unit, "unresolved-alias", command.verb);
  const expansion = parseAliasListing(listing, "git").get(command.verb.toLowerCase());
  if (expansion === undefined) return unresolved(state, unit, "unknown-git-verb", command.verb);
  const args = rawOf(command.args);
  if (expansion.startsWith("!")) return visit(state, child(unit, "inner", "git alias !", joined(expansion.slice(1), args)));
  return visit(state, child(unit, "inner", "git alias", joined("git", rawOf(command.global.words), expansion, args)));
}

function resolveGhAlias(state, unit, command) {
  const listing = state.ports.readGhAliases?.() ?? null;
  if (listing === null) return unresolved(state, unit, "unresolved-alias", command.unknownVerb.value);
  const expansion = parseAliasListing(listing, "gh").get(command.unknownVerb.value);
  if (expansion === undefined) return unresolved(state, unit, "gh-extension", command.unknownVerb.value);
  const rest = command.args.filter((word) => word !== command.unknownVerb);
  if (expansion.startsWith("!")) return visit(state, child(unit, "inner", "gh alias !", joined(expansion.slice(1), rawOf(rest))));
  return visit(state, child(unit, "inner", "gh alias", joined("gh", expandGhAlias(expansion, rest))));
}

function expandWritten(state, read, text) {
  if (Buffer.byteLength(text) > MAX_SCRIPT_BYTES) {
    unresolved(state, read.unit, "unresolved-carrier", read.word.value);
    return;
  }
  visit(state, child(read.unit, "script-text", `${read.name} ${read.word.value}`, text, { flavor: read.flavor, source: read.word.value }));
}

function settle(state) {
  settleReads(state, (read, text) => expandWritten(state, read, text), (read) => unresolved(state, read.unit, "unresolved-carrier", read.word.value));
}

export function unwrap(text, ports = {}, tables = shippedTables()) {
  const state = { units: [], unresolved: [], seenUnresolved: new Map(), ports, tables, ...fileState() };
  const root = { text, kind: "call", via: "call", depth: 0, parent: null };
  try {
    withScanBudget(SCAN_STEP_LIMIT, () => {
      visit(state, root);
      settle(state);
    });
  } catch (error) {
    if (!isScanLimit(error)) throw error;
    unresolved(state, state.units[0] ?? record(state, root, null), "unparsable", text, true);
  }
  return { units: state.units, unresolved: state.unresolved };
}
