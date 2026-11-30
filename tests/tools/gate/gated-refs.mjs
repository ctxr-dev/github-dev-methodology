const GATED_REFS = [/^refs\/heads\/main$/, /^refs\/heads\/feat\/v2$/, /^refs\/tags\/v/];

export const isGatedRef = (ref) => GATED_REFS.some((pattern) => pattern.test(ref));

export const isReleaseRef = (ref) => ref.startsWith("refs/tags/v");
