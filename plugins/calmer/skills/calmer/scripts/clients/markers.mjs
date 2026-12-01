export const OMP_MARKERS = Object.freeze(["OMPCODE", "PI_SESSION_ID"]);

export const isSet = (value) => typeof value === "string" && value !== "";

export const textOrNull = (value) => (isSet(value) ? value : null);

export const hasOmpMarkers = (env = {}) => OMP_MARKERS.some((name) => isSet(env[name]));
