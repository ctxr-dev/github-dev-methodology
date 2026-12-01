import { gatePreview } from "../core/authority/preview-gate.mjs";
import { UPSTREAM_ID } from "../core/contribute/record.mjs";
import { repoId } from "../core/identity.mjs";
import { readStoredPreview } from "../core/preview.mjs";
import { ADAPTERS } from "./detect.mjs";
import { kitOf } from "./secrets/kit.mjs";

export const CONTRIBUTION_KIND = "contribute-send";

const NO_REPOSITORY = "global";

const boundRepoOf = (preview, here) => (preview?.kind === CONTRIBUTION_KIND ? UPSTREAM_ID : here);

function storedPreview(kit, id) {
  try {
    return readStoredPreview({ atomic: kit.atomic, home: kit.home, id });
  } catch {
    return null;
  }
}

export function previewGateOf({ client, call, ports, state }) {
  const here = state.identity ? repoId(state.identity) : NO_REPOSITORY;
  const limits = ADAPTERS[client]?.questionLimits ?? {};
  return async (id) => {
    const kit = kitOf(ports);
    const preview = kit === null ? null : storedPreview(kit, id);
    return gatePreview({ id, readPreview: () => preview, mask: (text) => kit.masker.mask(text), now: ports.now(), repo: boundRepoOf(preview, here), session: call.sessionId ?? null, home: ports.home, limits });
  };
}
