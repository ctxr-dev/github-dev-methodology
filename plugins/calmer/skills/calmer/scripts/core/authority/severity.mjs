export const SEVERITY = Object.freeze({ allow: 0, ask: 1, deny: 2 });

const SEND_TIE_BREAK = 0.01;

const rankOf = (finding) => {
  const base = finding.decision === "deny" && finding.fromAsk === true ? (SEVERITY.ask + SEVERITY.deny) / 2 : SEVERITY[finding.decision];
  return typeof finding.rule === "string" && finding.rule.startsWith("send-") ? base + SEND_TIE_BREAK : base;
};

export const strictest = (findings) => findings.reduce((best, finding) => (best === null || rankOf(finding) > rankOf(best) ? finding : best), null);
