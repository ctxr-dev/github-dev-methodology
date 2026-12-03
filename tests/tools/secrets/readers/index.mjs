import { readRules } from "../rules.mjs";
import { read as credsweeper } from "./credsweeper-yaml.mjs";
import { read as gitleaks } from "./gitleaks-toml.mjs";
import { read as kingfisher } from "./kingfisher-yaml.mjs";
import { read as noseyparker } from "./noseyparker-yaml.mjs";
import { read as secretlint } from "./secretlint-ts.mjs";
import { read as securityUtilities } from "./security-utilities-cs.mjs";
import { read as trivy } from "./trivy-go.mjs";
import { read as veles } from "./veles-go.mjs";

export const DEFAULT_KIND = "json";

const READERS = Object.freeze({
  [DEFAULT_KIND]: readRules,
  "gitleaks-toml": gitleaks,
  "noseyparker-yaml": noseyparker,
  "kingfisher-yaml": kingfisher,
  "credsweeper-yaml": credsweeper,
  "trivy-go": trivy,
  "veles-go": veles,
  "secretlint-ts": secretlint,
  "security-utilities-cs": securityUtilities,
});

export const KINDS = Object.freeze(Object.keys(READERS));

export const readerFor = (kind = DEFAULT_KIND) => (Object.hasOwn(READERS, kind) ? READERS[kind] : null);
