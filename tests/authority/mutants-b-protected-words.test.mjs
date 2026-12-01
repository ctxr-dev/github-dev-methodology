import { test } from "node:test";
import { protectedProbes, runMutants } from "./lib/mutants-b-kit.mjs";

const LINK = "/h/work/repo/h";
const WITH_LINK = { facts: { realpath: (path) => (path === LINK ? "/h" : ["/", "/h", "/h/work", "/h/work/repo"].includes(path) ? path : null) } };
const AT_HOME = { cwd: "/h" };
const AT_WORK = { cwd: "/h/work" };
const HOMES = { homeOf: (name) => (name === "alice" ? "/h" : null) };

const GROUPS = {
  M100: [
    ...protectedProbes("ask", ["curl --create-dirs -o h/.calmer/repos/github.com/o/r/config.json http://x", "tar -x -C h -f a.tar"], WITH_LINK),
    ...protectedProbes("ask", ["tar -x -C .. -f a.tar"], AT_WORK),
    ...protectedProbes("ask", ["node -e \"fs.appendFileSync('~/.zshrc','x')\""], undefined, "protected-interpreter"),
    ...protectedProbes("ask", ["tee .calmer/config.json"], AT_HOME, "policy-files"),
  ],
  M101: protectedProbes("ask", ["unzip -od$HOME a.zip", "gh run download 1 -D=$HOME", "make install DESTDIR=$HOME"]),
  M102: [
    ...protectedProbes("ask", ['docker run -v "$HOME:/h" alpine true', "docker run --mount type=bind,source=$HOME,target=/h alpine true"]),
    ...protectedProbes("allow", ["docker run -v $PWD/src:/app alpine true"]),
  ],
  M110: [
    ...protectedProbes("ask", ["curl -o ~+/.zshrc http://x"], AT_HOME, "protected-any-verb"),
    ...protectedProbes("ask", ["cp x ~alice/.zshrc"], HOMES, "policy-files"),
    ...protectedProbes("ask", ["cp x ~zzqq9/.zshrc", "cp x ~-/.zshrc"], undefined, "write-argument-unresolved"),
  ],
  M111: [
    ...protectedProbes("ask", ["ed ~/.zsh?c", "ed ~/.zsh*"], undefined, "protected-any-verb"),
    ...protectedProbes("deny", ["rm -rf ~/.calm[e]r"]),
    ...protectedProbes("allow", ["rm src/*.js", "cat src/*.js"]),
  ],
  M112: [
    ...protectedProbes("ask", ["echo x > ~/.zshrc", "echo x >| ~/.zshrc", "echo x &> ~/.zshrc", "echo x &>> ~/.zshrc", "echo x <> ~/.zshrc", "echo x >& ~/.zshrc", "echo x >! ~/.zshrc", "echo x >>! ~/.zshrc", "echo x 2> ~/.zshrc", "echo x 2>| ~/.zshrc", "echo x 1>>! ~/.zshrc"], undefined, "policy-files"),
    ...protectedProbes("allow", ["echo x 2>&1", "echo x >&2", "echo x <&0", "echo x 2>&-"], { cwd: "/h/.calmer" }),
  ],
  M113: [
    ...protectedProbes("ask", ["HISTFILE=~/.zshrc bash -i"]),
    ...protectedProbes("allow", ["PATH=$HOME/bin:$PATH node x.js"]),
  ],
  M114: protectedProbes("ask", ["echo x>~/.zshrc", "(cat a>~/.zshrc)", "{ echo x;}>~/.zshrc", "echo x;echo y>~/.zshrc"], undefined, "policy-files"),
  M125: [
    ...protectedProbes("ask", ["cat a > >(tee ~/.calmer/config.json)", "diff <(cat ~/.calmer/config.json) <(tee ~/.calmer/config.json)"]),
    ...protectedProbes("allow", ["cmd 2> >(cat)"], { cwd: null }),
    ...protectedProbes("allow", ["cmd 2> >(tee err.log)", "echo '>(rm -rf ~)'", "echo \">(tee ~/.calmer/config.json)\""]),
  ],
};

const RESOLVE = "resolve-path.mjs";
const MUTANTS = [
  ["M100", "realpath is applied only when the whole path exists", { file: RESOLVE, from: "for (let length = components.length; length >= 0; length -= 1) {", to: "for (let length = components.length; length >= components.length; length -= 1) {" }],
  ["M100", "a relative word is not resolved against the cwd", { file: "protected-resolve.mjs", from: "`${escapeLiteral(env.cwd)}/${text}`", to: "text" }],
  ["M100", "the interpreter rule does not resolve the word like the halves do", { file: "protected-interpreter.mjs", from: "const own = { raw: candidate, plain: true };", to: 'const own = { raw: candidate.replace(/^~/, "/zz"), plain: true };' }],
  ["M101", "the part after a letter of a cluster is left out", { file: "protected-atoms.mjs", from: 'for (let k = start + 1; k < end && CLUSTER_LETTER.test(charOf(atoms[k]) ?? ""); k += 1) add(k + 1, end);', to: "" }],
  ["M101", "the part after an equals sign is left out", { file: "protected-atoms.mjs", from: 'if (char === "=") add(k + 1, end);', to: "" }],
  ["M102", "a word is not split at a colon or a comma", { file: "protected-atoms.mjs", from: 'if ((char === ":" || char === ",") && depth === 0) {', to: "if (false) {" }],
  ["M110", "a plus tilde is a relative path", { file: "protected-resolve.mjs", from: 'first.c !== "~" || first.q) return { atoms };', to: 'first.c !== "~" || first.q || charOf(atoms[1]) === "+") return { atoms };' }],
  ["M110", "a login name is not looked up", { file: "protected-resolve.mjs", from: "else if (name !== \"-\") home = env.homeOf?.(name) ?? null;", to: 'else if (name !== "-") home = null;' }],
  ["M110", "an unknown name passes", { file: "protected-resolve.mjs", from: 'return present(home) ? { atoms: [...literals(home), ...atoms.slice(end)] } : { why: "tilde" };', to: "return present(home) ? { atoms: [...literals(home), ...atoms.slice(end)] } : { atoms };" }],
  ["M111", "a pattern is not matched as a pattern", { file: "protected-resolve.mjs", from: "const wild = parts.findIndex(live);", to: "const wild = -1;" }],
  ["M111", "a pattern that matches nothing protected asks", { file: "protected-set.mjs", from: 'return entry.projects.some((project) => projectIntersects(project, pattern)) ? "exact" : null;', to: 'return entry.projects.some((project) => projectIntersects(project, pattern)) || pattern.length > 0 ? "exact" : null;' }],
  ["M112", "the clobber form is not an output redirect", { file: "protected-view.mjs", from: 'new Set([">", ">>", ">|", "&>", "&>>", "<>", ">&"])', to: 'new Set([">", ">>", "&>", "&>>", "<>", ">&"])' }],
  ["M112", "the all-output form is not an output redirect", { file: "protected-view.mjs", from: 'new Set([">", ">>", ">|", "&>", "&>>", "<>", ">&"])', to: 'new Set([">", ">>", ">|", "<>", ">&"])' }],
  ["M112", "the read-write form is not an output redirect", { file: "protected-view.mjs", from: 'new Set([">", ">>", ">|", "&>", "&>>", "<>", ">&"])', to: 'new Set([">", ">>", ">|", "&>", "&>>", ">&"])' }],
  ["M112", "the duplicate form is not an output redirect", { file: "protected-view.mjs", from: 'new Set([">", ">>", ">|", "&>", "&>>", "<>", ">&"])', to: 'new Set([">", ">>", ">|", "&>", "&>>", "<>"])' }],
  ["M112", "the zsh bang form is not read", { file: "protected-view.mjs", from: "BANG_OPS.has(redirect.op) ? bangTargets(segment, target) : [target]", to: "[target]" }],
  ["M112", "a descriptor copy is a redirect to a file", { file: "protected-view.mjs", from: 'else if (redirect.op === ">&" && DESCRIPTOR_COPY.test(target.value)) continue;', to: "" }],
  ["M113", "the value of a leading assignment is dropped", { file: "protected-view.mjs", from: "for (const variable of eff.vars) consider(variable.word);", to: "" }],
  ["M114", "a word is not ended by a redirect operator", { file: "words.mjs", from: '"(", ")", "<", ">"]);', to: '"(", ")", "<"]);' }],
  ["M114", "a word ends only at a blank", { file: "words.mjs", from: 'new Set([" ", "\\t", "\\r", "\\n", "|", "&", ";", "(", ")", "<", ">"])', to: 'new Set([" ", "\\t", "\\r", "\\n"])' }],
  ["M125", "the text of a process substitution is the target of the redirect before it", { file: "protected-atoms.mjs", from: 'if (raw.startsWith("<(") || raw.startsWith(">(")) return [];', to: "" }],
  ["M125", "a process substitution is not unwrapped", { file: "unwrap.mjs", from: 'if (sub.kind === "arith") {', to: 'if (sub.kind === "arith" || sub.kind === ">(" || sub.kind === "<(") {' }],
  ["M125", "the text of a quoted process substitution is unwrapped", { file: "words.mjs", from: "const c = text[i];\n    if (c === \"\\\\\" && i + 1 < text.length) {\n      const next = text[i + 1];", to: "const c = text[i];\n    if (c === \">\" && text[i + 1] === \"(\") { const end = matchClose(text, i + 2, \"(\", \")\"); word.subs.push({ kind: \">(\", text: text.slice(i + 2, end < 0 ? text.length : end) }); }\n    if (c === \"\\\\\" && i + 1 < text.length) {\n      const next = text[i + 1];" }],
];

runMutants(test, GROUPS, MUTANTS);
