const PUSHSCAN = "plugins/calmer/skills/calmer/scripts/core/secrets/pushscan.mjs";
const MERGE_TEST = "tests/secrets/controls/push-merge.test.mjs";
const UNREADABLE_TEST = "tests/secrets/controls/push-unreadable.test.mjs";

const OUTBOUND = "plugins/calmer/skills/calmer/scripts/core/secrets/outbound.mjs";
const ROUTES_TEST = "tests/secrets/controls/outbound-routes.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const NUL_MERGE = killer(MERGE_TEST, "C81: a token that only the resolution of a NUL file holds is denied as binary");
const DIFF_MERGE = killer(MERGE_TEST, "C81: a token that only the resolution of a -diff file holds is denied as binary");
const COMBINED_LINE = killer(MERGE_TEST, "C81: the reader takes the columns of a three-parent and a four-parent merge");
const SHALLOW_PUSH = killer(UNREADABLE_TEST, "C85: a clone made with --depth 1 whose push range holds the boundary commit is denied");

const GLOB = killer(ROUTES_TEST, "C164: a glob operand and a file that starts with an archive signature are an unresolved carrier, also when the archive holds only .env");
const FIELDS = killer(ROUTES_TEST, "C223: a deciding field that cannot be read is denied on every client with the sentence of its kind and none of the query");

export const rows = [
  { id: "m18-a-combined-binary-part-is-read-as-no-content", mutant: "M18", defect: "the hook does not mark a combined part that prints Binary files differ as binary", killedBy: [NUL_MERGE, DIFF_MERGE, COMBINED_LINE], edits: [swap(PUSHSCAN, "if (/^Binary files (.* )?differ$/.test(text)) part.binary = true;", "if (/^Binary files .* differ$/.test(text)) part.binary = true;")] },
  { id: "m17-the-push-treats-a-shallow-boundary-as-clean", mutant: "M17", defect: "the push scan reads a range that holds a shallow boundary commit as a clean read", killedBy: [SHALLOW_PUSH], edits: [swap(PUSHSCAN, "if (!resolved.ok || resolved.shallow) return refuse", "if (!resolved.ok) return refuse")] },
  { id: "m17-the-scan-by-id-treats-a-shallow-boundary-as-clean", mutant: "M17", defect: "the scan by id clears a push record whose range holds a shallow boundary commit", killedBy: [SHALLOW_PUSH], edits: [swap(PUSHSCAN, "if (!listed.ok || listed.shallow) return", "if (!listed.ok) return")] },
  { id: "m34-a-glob-operand-is-read-as-clean", mutant: "M34", defect: "a glob operand of gh release create is not an unresolved carrier", killedBy: [GLOB], edits: [swap(OUTBOUND, 'if (/[*?[]/.test(path) || path === "-")', 'if (path === "-")')] },
  { id: "m34-an-archive-passes-as-clean", mutant: "M34", defect: "a file that starts with an archive signature passes as clean", killedBy: [GLOB], edits: [swap(OUTBOUND, "if (SIGNATURES.some(", "if ([].some(")] },
  { id: "m77-an-unreadable-query-is-asked", mutant: "M77", defect: "a deciding field that cannot be read is asked instead of denied", killedBy: [FIELDS], edits: [swap(OUTBOUND, "if (send.deciding) return answer(\"deny\"", "if (send.deciding) return answer(\"ask\"")] },
  { id: "m86-an-unreadable-event-passes", mutant: "M86", defect: "a gh api write whose event or enforcement cannot be read passes", killedBy: [FIELDS], edits: [swap(OUTBOUND, 'new Set(["query", "event", "enforcement"])', 'new Set(["query"])')] },
];
