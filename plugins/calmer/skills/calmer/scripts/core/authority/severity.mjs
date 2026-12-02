export const SEVERITY = Object.freeze({ allow: 0, ask: 1, deny: 2 });

const rankOf = (finding) => (finding.decision === "deny" && finding.fromAsk === true ? (SEVERITY.ask + SEVERITY.deny) / 2 : SEVERITY[finding.decision]);

export const strictest = (findings) => findings.reduce((best, finding) => (best === null || rankOf(finding) > rankOf(best) ? finding : best), null);
