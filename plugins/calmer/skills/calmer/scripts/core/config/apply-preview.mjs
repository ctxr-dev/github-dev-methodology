import { IncompatibleFormat } from "../fs-atomic.mjs";
import { repoId } from "../identity.mjs";
import { EXIT } from "../output.mjs";
import { readStoredPreview, verifyApply } from "../preview.mjs";

export const repoLabel = (env) => (env.identity ? repoId(env.identity) : "global");

const refused = (message) => ({ exit: EXIT.error, lines: [message] });

export function openPreview({ id, env, kind, what }) {
  let stored = null;
  try {
    stored = readStoredPreview({ atomic: env.atomic, home: env.home, id });
  } catch (error) {
    if (error instanceof IncompatibleFormat) throw error;
  }
  if (stored === null) return refused(`calmer: there is no preview with the id ${id}`);
  const verdict = verifyApply({ preview: stored, id, now: env.now, repo: repoLabel(env), session: env.session, home: env.home });
  if (!verdict.ok) return refused(verdict.message);
  if (stored.kind !== kind) return refused(`calmer: this preview is not ${what}`);
  return { stored };
}
