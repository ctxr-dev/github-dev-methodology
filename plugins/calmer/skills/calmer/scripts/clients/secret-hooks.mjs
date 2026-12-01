export function createOutbound({ client, ports }) {
  return undefined;
}

export async function judgeSecrets({ client, payload, call, ports }) {
  return null;
}

export async function maskResult({ client, event, payload, ports }) {
  return { changed: false };
}
