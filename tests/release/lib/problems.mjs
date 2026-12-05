import { changelogProblems } from "./changelog.mjs";
import { docsPinProblems } from "./docs-pin.mjs";
import { doneProblems } from "./done.mjs";
import { integrityProblems } from "./integrity.mjs";
import { limitProblems } from "./limits.mjs";
import { pathProblems } from "./paths.mjs";
import { packageFilesProblems, packageMetadataProblems, scriptProblems } from "./scripts.mjs";
import { shippedProblems } from "./shipped.mjs";
import { catalogProblems, versionProblems } from "./versions.mjs";

export const CHECKS = [
  { name: "versions", run: versionProblems },
  { name: "catalogs", run: catalogProblems },
  { name: "docs pin", run: docsPinProblems },
  { name: "hook and extension paths", run: pathProblems },
  { name: "package scripts", run: scriptProblems },
  { name: "package files", run: packageFilesProblems },
  { name: "package metadata", run: packageMetadataProblems },
  { name: "changelog", run: changelogProblems },
  { name: "integrity list", run: integrityProblems },
  { name: "not shipped", run: shippedProblems },
  { name: "README limits", run: limitProblems },
  { name: "runbook", run: doneProblems },
];

export const releaseProblems = (root) => CHECKS.flatMap(({ name, run }) => run(root).map((problem) => `${name}: ${problem}`));
