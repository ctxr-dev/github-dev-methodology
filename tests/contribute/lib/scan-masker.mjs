import { createMasker } from "../../../plugins/calmer/skills/calmer/scripts/core/secrets/mask.mjs";
import { DATA_DIR } from "../../secrets/controls/helpers.mjs";

export const tokenOf = (n = 0) => ["ghp", "_", String(10 + n), "cdefghijklmnopqrstuvwxyz0123456789"].join("");

export const TOKEN = tokenOf();

export const MASKER = createMasker({ dataDir: DATA_DIR, env: {}, requireManifest: false, minRules: 0 });

export function spiedMasker(masker = MASKER) {
  const calls = [];
  return {
    calls,
    mask: (text, options) => masker.mask(text, options),
    scan(text, options) {
      calls.push(text);
      return masker.scan(text, options);
    },
  };
}
