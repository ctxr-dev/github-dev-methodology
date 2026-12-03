const outranks = (a, b) => a.tier - b.tier || (a.rule < b.rule ? -1 : 1);

function settle(cluster) {
  const winner = [...cluster].sort(outranks)[0];
  const first = cluster[0];
  const end = cluster.reduce((high, hit) => Math.max(high, hit.end), 0);
  return { ...winner, start: first.start, end, line: first.line, length: end - first.start };
}

export function collapseHits(hits) {
  const ordered = [...hits].sort((a, b) => a.start - b.start || b.end - a.end);
  const secrets = [];
  let cluster = [];
  let reach = 0;
  for (const hit of ordered) {
    if (cluster.length > 0 && hit.start >= reach) {
      secrets.push(settle(cluster));
      cluster = [];
    }
    reach = cluster.length === 0 ? hit.end : Math.max(reach, hit.end);
    cluster.push(hit);
  }
  if (cluster.length > 0) secrets.push(settle(cluster));
  return secrets;
}

export function onePerSecret(masker) {
  return Object.freeze({
    mask: (text, options) => masker.mask(text, options),
    scan: async (text, options) => {
      const result = await masker.scan(text, options);
      return { ...result, hits: collapseHits(result.hits) };
    },
  });
}
