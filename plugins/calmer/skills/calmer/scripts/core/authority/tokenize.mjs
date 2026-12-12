import { readCommands } from "./commands.mjs";
import { blankText, groupingForms, holdsSegment } from "./grouping.mjs";
import { lex } from "./lexer.mjs";
import { shippedTables } from "./option-tables.mjs";
import { segmentsOf } from "./segments.mjs";

export function describeSegment(segment, tables = shippedTables()) {
  return { ...segment, commands: readCommands(segment, tables), variableCommand: segment.program !== null && segment.program.dynamic };
}

export function tokenize(text, tables = shippedTables()) {
  const lexed = lex(text);
  const segments = segmentsOf(lexed).map((segment) => describeSegment(segment, tables));
  const blanked = blankText(text, segments);
  const forms = groupingForms(blanked, segments);
  return {
    text,
    unbalanced: lexed.unbalanced,
    markers: lexed.markers,
    heredocs: lexed.heredocs,
    arithmetic: lexed.arithmetic,
    tokens: lexed.tokens,
    segments,
    blanked,
    forms,
    grouped: forms.length > 0,
  };
}

export function oneSimpleCommand(call, segmentTest) {
  const holds = holdsSegment(call.text, segmentTest);
  return { holds, grouped: call.grouped, forms: call.forms, deny: holds && call.grouped };
}

export { holdsSegment };
