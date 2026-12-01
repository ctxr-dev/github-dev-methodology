import { layerKind } from "../registry/resolve.mjs";

const ownValue = (state, key) => state.layers.find((layer) => layerKind(layer) === state.scope)?.set?.[key] ?? {};

function withEntry(state, key, entry, value) {
  return { op: "set", key, value: { ...ownValue(state, key), [entry]: value } };
}

function withoutEntry(state, key, entry) {
  const rest = Object.fromEntries(Object.entries(ownValue(state, key)).filter(([name]) => name !== entry));
  return Object.keys(rest).length === 0 ? { op: "unset", key } : { op: "set", key, value: rest };
}

export const setWrite = (state, question, binding, value) => (question.entry === undefined ? { op: "set", key: binding.keys[0], value } : withEntry(state, binding.keys[0], question.entry, value));

export const inheritWrites = (state, question, binding) => (question.entry === undefined ? binding.keys.map((key) => ({ op: "unset", key })) : [withoutEntry(state, binding.keys[0], question.entry)]);
