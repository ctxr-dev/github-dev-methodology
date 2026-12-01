import { buildBundle } from "./bundle.mjs";
import { collectFacts } from "./facts.mjs";

export function evidenceBundle({ deps, source }) {
  const facts = collectFacts({ exec: deps.exec, manifestPath: deps.manifestPath, client: deps.client ?? null, clientVersion: deps.clientVersion ?? null, commit: deps.commit ?? null });
  return buildBundle({ ...facts, drift: source.drift, failing: source.failing }, { who: deps.who, hide: deps.hide });
}
