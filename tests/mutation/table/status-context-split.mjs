const PACK = "plugins/calmer/skills/calmer/scripts/core/context/pack.mjs";
const UNTRUSTED = "plugins/calmer/skills/calmer/scripts/core/acceptance/untrusted.mjs";
const PACK_TEST = "tests/status/pack.test.mjs";
const SOURCES_TEST = "tests/status/pack-sources.test.mjs";

const swap = (file, find, replace) => ({ file, find, replace });
const killer = (file, test) => ({ file, test });

const READ_FLAGGED = killer(PACK_TEST, "C216: a VERIFY line of a collaborator with permission read, or of a triager, is flagged");
const FAILED_FLAGGED = killer(PACK_TEST, "C216: a VERIFY line of an author whose permission read fails is flagged");
const BRIEF_FLAGGED = killer(SOURCES_TEST, "C123: every VERIFY line of a plain brief file is flagged, whoever wrote the brief");

const AUTHOR_TRUST = "  const trusted = await deps.trustOf(item.author?.login);";
const FLAG_TEST = "  const flagged = verify.some((entry) => entry.flag !== null);";
const BRIEF_TRUST = 'association: "none", body: text, trusted: false,';
const TRUSTED_ROLES = 'export const TRUSTED_ROLES = Object.freeze(["admin", "maintain", "write"]);';
const READ_FAILS = "  } catch {\n    return false;\n  }\n}\n\nexport const flagVerify";

export const rows = [
  { id: "m69-collaborator-association-is-trusted", mutant: "M69", defect: "an issue author whose association is collaborator is trusted without the permission read, so a read-only collaborator's VERIFY line is not flagged", killedBy: [READ_FLAGGED], edits: [swap(PACK, AUTHOR_TRUST, '  const trusted = (await deps.trustOf(item.author?.login)) || lowered(item.author?.association) === "collaborator";')] },
  { id: "m69-author-permission-is-not-read", mutant: "M69", defect: "the pack never reads the permission of the issue author, so every VERIFY line of an issue counts as trusted", killedBy: [READ_FLAGGED, FAILED_FLAGGED], edits: [swap(PACK, AUTHOR_TRUST, "  const trusted = true;")] },
  { id: "m69-read-role-is-trusted", mutant: "M69", defect: "the role read counts as trusted, so a collaborator with permission read has no flag on a VERIFY line", killedBy: [READ_FLAGGED], edits: [swap(UNTRUSTED, TRUSTED_ROLES, 'export const TRUSTED_ROLES = Object.freeze(["admin", "maintain", "write", "read"]);')] },
  { id: "m69-failed-permission-read-is-trusted", mutant: "M69", defect: "a failed permission read counts as trusted, so the VERIFY line of an author whose access cannot be read has no flag", killedBy: [FAILED_FLAGGED], edits: [swap(UNTRUSTED, READ_FAILS, "  } catch {\n    return true;\n  }\n}\n\nexport const flagVerify")] },
  { id: "m69-verify-flag-is-never-printed", mutant: "M69", defect: "the pack never marks its VERIFY block with the flag, so no VERIFY line of an issue is flagged", killedBy: [READ_FLAGGED, BRIEF_FLAGGED], edits: [swap(PACK, FLAG_TEST, "  const flagged = false;")] },
  { id: "m69-brief-verify-lines-are-trusted", mutant: "M69", defect: "the author of a plain brief file counts as trusted, so the VERIFY lines of a brief file are not flagged", killedBy: [BRIEF_FLAGGED], edits: [swap(PACK, BRIEF_TRUST, 'association: "none", body: text, trusted: true,')] },
];
