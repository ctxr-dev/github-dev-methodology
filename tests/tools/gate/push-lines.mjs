export const ZERO_SHA = /^0+$/;

export function parsePushLines(text) {
  return text.split("\n").filter((line) => line.trim() !== "").map((line) => {
    const [localRef, localSha, remoteRef, remoteSha] = line.trim().split(/\s+/);
    return { localRef, localSha, remoteRef, remoteSha };
  });
}
