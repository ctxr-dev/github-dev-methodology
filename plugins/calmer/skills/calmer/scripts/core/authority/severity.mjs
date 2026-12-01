export const SEVERITY = Object.freeze({ allow: 0, ask: 1, deny: 2 });

export const strictest = (findings) => findings.reduce((best, finding) => (best === null || SEVERITY[finding.decision] > SEVERITY[best.decision] ? finding : best), null);
