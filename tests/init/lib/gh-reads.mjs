const NOT_FOUND = Object.freeze({ status: 1, signal: null, stdout: "", stderr: "Not Found", error: null });
const found = (id) => ({ status: 0, signal: null, stdout: `${id}\n`, stderr: "", error: null });

export function ghReads(known = {}) {
  const calls = [];
  const exec = {
    run(tool, args) {
      calls.push([tool, ...args]);
      const endpoint = args.find((arg) => /^(users|orgs)\//.test(arg));
      const id = endpoint === undefined ? undefined : known[decodeURIComponent(endpoint)];
      return id === undefined ? NOT_FOUND : found(id);
    },
  };
  return { exec, calls };
}
