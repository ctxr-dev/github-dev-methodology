const PACK = "plugins/calmer/skills/calmer/scripts/core/context/pack.mjs";
const UNTRUSTED = "plugins/calmer/skills/calmer/scripts/core/acceptance/untrusted.mjs";
const PACK_TEST = "tests/status/pack.test.mjs";
const SOURCES_TEST = "tests/status/pack-sources.test.mjs";
const LINES = "plugins/calmer/skills/calmer/scripts/core/status/lines.mjs";
const SERVICES = "plugins/calmer/skills/calmer/scripts/core/status/services.mjs";
const TEXT_FILE = "plugins/calmer/skills/calmer/scripts/core/status/text-file.mjs";
const LINES_TEST = "tests/status/lines.test.mjs";
const PULL_TEST = "tests/status/pull-source.test.mjs";
const LIMITS_TEST = "tests/status/pack-limits.test.mjs";
const TEXT_FILE_TEST = "tests/status/text-file.test.mjs";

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
  { id: "m460-status-row-names-the-author-as-asked", mutant: "M460", defect: "every row prints a wait, so a row that waits on nobody names the author of its pull request as the one asked", killedBy: [killer(LINES_TEST, "a row that waits on nobody prints no wait and never names the author as the one asked")], edits: [swap(LINES, 'const askedOf = (row, detail) => (row.state === "waiting" ? detail : { ...detail, who: [] });', "const askedOf = (row, detail) => detail;")] },
  { id: "m461-host-error-text-is-not-cut", mutant: "M461", defect: "the reason of a failed read is printed as the host wrote it, so a long error with a newline and an escape reaches the pack", killedBy: [killer(LIMITS_TEST, "a host error that is 5,000 characters long and holds a newline and an escape is one safe, cut line in the pack"), killer(LIMITS_TEST, "the same error from the brief file is one safe, cut line")], edits: [swap(PACK, "const reasonOf = (error) => clip(escapeRefused(String(error?.message ?? error)));", "const reasonOf = (error) => String(error?.message ?? error);")] },
  { id: "m462-permission-reads-have-no-cap", mutant: "M462", defect: "the pack reads the permission of every commenter, so a thread of hundreds of people costs hundreds of host calls", killedBy: [killer(LIMITS_TEST, "the permission reads of one pack stop at 30 people, and the rest are left out")], edits: [swap(PACK, "cache.size < MAX_PERMISSION_READS ? authorTrusted(permissionOf, login) : false", "authorTrusted(permissionOf, login)")] },
  { id: "m462-permission-is-read-for-every-association", mutant: "M462", defect: "the pack reads the permission of commenters whose association cannot carry write access, so strangers cost host calls", killedBy: [killer(LIMITS_TEST, "forty commenters with no write-capable association cost no permission read and are all left out")], edits: [swap(PACK, "READ_ASSOCIATIONS.has(lowered(comment.association)) && (await trustOf(comment.who))", "(await trustOf(comment.who))")] },
  { id: "m463-unread-pull-requests-stay-silent", mutant: "M463", defect: "a setup with no change host shows no pull request and says nothing, so the missing column looks like a clean state", killedBy: [killer(PULL_TEST, "a profile that opens pull requests but has no change host warns that pull requests are not read")], edits: [swap(SERVICES, "if (changeHost === null) return unread(NO_PULL_SOURCE);", "if (changeHost === null) return unread();")] },
  { id: "m463-off-here-sentence-is-dropped", mutant: "M463", defect: "a project on a host without GitHub features prints the unread-pull-requests warning instead of the one off-here sentence", killedBy: [killer(PULL_TEST, "a project on a host without GitHub features says so once and does not also say that pull requests are unread")], edits: [swap(SERVICES, "warnings: off === null ? warnings : [off]", "warnings")] },
  { id: "m464-unreadable-ancestor-is-silent", mutant: "M464", defect: "an ancestor that cannot be read is dropped without a word, so the reader of the pack believes the chain ends there", killedBy: [killer(LIMITS_TEST, "an ancestor that cannot be read is named with its reason, and an ancestor that was deleted is not")], edits: [swap(PACK, "notes.push(`ancestor ${next} could not be read: ${reasonOf(error)}`);", "void next;")] },
  { id: "m465-reviewer-matches-any-person-of-its-kind", mutant: "M465", defect: "a comment is kept as a reviewer's when its author has the same kind as any configured reviewer, whoever the person is", killedBy: [killer(LIMITS_TEST, "a reused login with another node id is not the configured reviewer"), killer(LIMITS_TEST, "a reviewer entry with no id matches nobody, not even the person whose login it names")], edits: [swap(PACK, "entries.some((entry) => matchPerson(entry, { id: comment.id, kind: comment.kind }))", "entries.some((entry) => entry.kind === comment.kind)")] },
  { id: "m465-reviewer-match-ignores-kind", mutant: "M465", defect: "a comment is kept as a reviewer's when its author has the node id of a configured reviewer of another kind", killedBy: [killer(LIMITS_TEST, "a human with the id of a bot reviewer is not that reviewer")], edits: [swap(PACK, "entries.some((entry) => matchPerson(entry, { id: comment.id, kind: comment.kind }))", "entries.some((entry) => entry.id === comment.id)")] },
  { id: "m465-reviewer-match-never-holds", mutant: "M465", defect: "no comment is ever kept as a reviewer's, so a bot whose login the host prints without [bot] is judged like a stranger", killedBy: [killer(LIMITS_TEST, "a bot reviewer is matched by its node id and kind even when the host prints its login without [bot]")], edits: [swap(PACK, "entries.some((entry) => matchPerson(entry, { id: comment.id, kind: comment.kind }))", "false")] },
  { id: "m466-text-file-size-is-not-checked", mutant: "M466", defect: "the shared text-file reader accepts a file of any size, so a 70 KB brief or task file is read whole", killedBy: [killer(TEXT_FILE_TEST, "one reader refuses a folder and a file over 64 KB with the words its caller gives, and reads a small file")], edits: [swap(TEXT_FILE, "if (stat.size > BODY_CAP) throw new Error(tooLong);", "if (stat.size < 0) throw new Error(tooLong);")] },
];
