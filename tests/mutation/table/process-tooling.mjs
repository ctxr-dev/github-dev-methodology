const LEDGER = "tests/tools/openspec/lib/ledger.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const TABLE_COUNT_FIND = "`${expected}` !== `${published}`";
const HEADER_COUNT_FIND = "published !== actual";
const MISSING_ROW_FIND = "!seen.has(file)";
const UNLISTED_FILE_FIND = "if (!entry) {";

const TABLE_MISMATCH = killer("tests/openspec/ledger.test.mjs", "a table row with swapped Active and History counts fails and names both");
const HEADER_MISMATCH = killer("tests/openspec/ledger.test.mjs", "a header total that disagrees with the ledger fails");
const MISSING_ROW = killer("tests/openspec/ledger.test.mjs", "the table has no row for a ledger file fails");
const UNLISTED_FILE = killer("tests/openspec/ledger.test.mjs", "the table lists a file that has no ledger rows fails");

export const rows = [
  {
    id: "m651-the-table-check-never-reports-a-stale-count",
    mutant: "M651",
    defect: "the ledger guard's docs/decisions.md table check never reports a stale Rows, Active, History, Deferred or Readings count for an area file",
    killedBy: [TABLE_MISMATCH],
    edits: [swap(LEDGER, TABLE_COUNT_FIND, "false")],
  },
  {
    id: "m651-the-header-check-never-reports-a-stale-total",
    mutant: "M651",
    defect: "the ledger guard's docs/decisions.md header check never reports a stale rows, decisions, active, history, deferred or plan-readings total",
    killedBy: [HEADER_MISMATCH],
    edits: [swap(LEDGER, HEADER_COUNT_FIND, "false")],
  },
  {
    id: "m651-the-table-check-never-reports-a-missing-row",
    mutant: "M651",
    defect: "the ledger guard's docs/decisions.md table never reports an area file that has no row in the table",
    killedBy: [MISSING_ROW],
    edits: [swap(LEDGER, MISSING_ROW_FIND, "false")],
  },
  {
    id: "m651-the-table-check-never-reports-an-unlisted-file",
    mutant: "M651",
    defect: "the ledger guard's docs/decisions.md table never reports a row that names a file with no ledger rows",
    killedBy: [UNLISTED_FILE],
    edits: [swap(LEDGER, UNLISTED_FILE_FIND, "if (false) {")],
  },
];
