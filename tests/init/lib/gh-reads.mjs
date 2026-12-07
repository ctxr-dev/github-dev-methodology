import { RequestFailed } from "../../../plugins/calmer/skills/calmer/scripts/core/request/errors.mjs";

export function ghReads(known = {}) {
  const calls = [];
  const transport = {
    async rest(method, path) {
      calls.push([method, path]);
      const id = known[decodeURIComponent(path)];
      if (id === undefined) throw new RequestFailed("calmer: github answered 404: Not Found", { status: 404 });
      return { status: 200, body: { node_id: id } };
    },
  };
  return { transport, calls };
}
