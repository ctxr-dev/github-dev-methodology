import { UPSTREAM_SLUG } from "./record.mjs";

const PLACE = "text";

function versionLine(bundle) {
  const parts = [
    `Calmer ${bundle.calmer.version ?? "unknown"}`,
    `${bundle.client.name} ${bundle.client.version ?? "unknown"}`,
    `${bundle.os.platform ?? "unknown"} ${bundle.os.release ?? ""} ${bundle.os.arch ?? ""}`.trim(),
    `Node ${bundle.node ?? "unknown"}`,
    `gh ${bundle.gh ?? "unknown"}`,
    `git ${bundle.git ?? "unknown"}`,
  ];
  return parts.join(", ");
}

export function privateReportText({ bundle }) {
  const lines = [`Private report for ${UPSTREAM_SLUG}`, `Versions: ${versionLine(bundle)}`];
  if (bundle.drift !== null) lines.push(`What changed: ${bundle.drift.what ?? ""}`, `What it affects: ${bundle.drift.affects ?? ""}`, `Notes: ${bundle.drift.changelog ?? "none"}`);
  if (bundle.failing !== null) lines.push(`Command: ${bundle.failing.command ?? ""}`, "Output:", bundle.failing.output);
  return `${lines.join("\n")}\n`;
}

export function buildPrivateReport({ bundle, policy, checks, ports }) {
  const text = privateReportText({ bundle });
  const result = checks.checkPrivateStrings(ports, [{ place: PLACE, text }]);
  if (!result.ok) return { ok: false, lines: [checks.privateStringsReason(result)], hits: result.hits };
  const lines = [
    `Private report page: ${policy.reportUrl}`,
    "Open the page for the user and paste the text below. Do not file it through the API: the user must see the report before it is sent.",
    "No fork, no issue and no copy were made.",
    "",
    ...text.trimEnd().split("\n"),
  ];
  return { ok: true, lines, text, hits: [] };
}
