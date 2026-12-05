const FIELDS = Object.freeze(["event", "needs_you", "reason", "position"]);
const REF = /^[^/]+\/([^#]+)#(\d+)$/;

export function parseRef(id) {
  const found = REF.exec(String(id));
  if (found === null) throw new Error(`calmer: "${id}" is not a pull request id`);
  return { repo: found[1], pr: Number(found[2]) };
}

export const tupleOf = (result) => JSON.stringify([result.verdict, ...FIELDS.map((field) => result[field]), result.exit ?? null]);

export function lineOf(snapshot, result, ts) {
  const { repo, pr } = parseRef(snapshot.id);
  const given = FIELDS.filter((field) => result[field] !== undefined);
  return { proto: 1, ts, repo, pr, sha: snapshot.headSha, ...Object.fromEntries(given.map((field) => [field, result[field]])) };
}
