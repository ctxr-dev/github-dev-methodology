import { join } from "node:path";
import { DYNAMIC_STAR, componentMatches, escapeLiteral, foldCase, hasWildcard, matchingPrefixes, patternMatchesComponents, sameComponents, splitComponents, startsWithComponents } from "./path-glob.mjs";
import { rootBases } from "./protected-roots.mjs";

const TEMPLATE = /^\{(\w+)\}/;
const LOADED = Object.freeze({
  "recorded-tools": { source: "recordedTools", list: "specs" },
  "git-config-files-record": { source: "gitConfigFiles", list: "specs" },
  "omp-catalog": { source: "ompCatalogs", list: "specs" },
  "omp-directory-marketplace": { source: "ompSources", list: "trees" },
});

function placed(path, physical) {
  const parts = splitComponents(path);
  const wild = parts.findIndex(hasWildcard);
  return wild < 0 ? physical(parts) : [...physical(parts.slice(0, wild)), ...parts.slice(wild)];
}

function expandPaths(templates, data, facts, physical) {
  return templates.flatMap((template) => {
    const match = TEMPLATE.exec(template);
    if (match === null) return [placed(template, physical)];
    return rootBases(match[1], data, facts).map((base) => placed(join(base, template.slice(match[0].length)), physical));
  });
}

const withoutGlobstar = (parts) => (parts.at(-1) === "**" ? parts.slice(0, -1) : parts);

const compileCarve = (exceptions) => ({
  working: exceptions.workingFiles.map((path) => withoutGlobstar(splitComponents(path))),
  still: exceptions.stillProtected.map((path) => withoutGlobstar(splitComponents(path))),
});

const foldedParts = (parts) => parts.map(foldCase);
const foldedPaths = (paths) => paths.map(foldedParts);

function folded(compiled) {
  const { carve } = compiled;
  return {
    ...compiled,
    specs: foldedPaths(compiled.specs),
    trees: foldedPaths(compiled.trees),
    wholes: foldedPaths(compiled.wholes),
    ancestors: foldedPaths(compiled.ancestors),
    projects: foldedPaths(compiled.projects),
    carve: carve === null ? null : { working: foldedPaths(carve.working), still: foldedPaths(carve.still) },
  };
}

function compileEntry(entry, data, facts, physical) {
  const compiled = { id: entry.id, kind: entry.kind, verdict: entry.verdict, specs: [], trees: [], wholes: [], ancestors: [], projects: [], carve: null };
  const paths = entry.kind === "project" ? [] : expandPaths(entry.paths, data, facts, physical);
  if (entry.kind === "tree") compiled.trees = paths;
  else if (entry.kind === "whole-folder") compiled.wholes = paths;
  else if (entry.kind === "ancestor") compiled.ancestors = paths;
  else if (entry.kind === "project") compiled.projects = entry.paths.map(splitComponents);
  else compiled.specs = paths;
  if (entry.kind === "record") {
    const loaded = LOADED[entry.id];
    if (loaded === undefined) throw new Error(`protected-paths.json record entry ${entry.id} has no loader`);
    for (const path of facts[loaded.source]) {
      const parts = physical(splitComponents(path));
      compiled[loaded.list].push(loaded.list === "specs" ? parts.map(escapeLiteral) : parts);
    }
  }
  if (entry.exceptions !== undefined) compiled.carve = compileCarve(entry.exceptions);
  return folded(compiled);
}

export function compileProtectedSet(data, facts, physical) {
  return { entries: data.entries.map((entry) => compileEntry(entry, data, facts, physical)) };
}

function variants(part) {
  if (!hasWildcard(part)) return [part];
  return [...new Set([part.replace(/[*\u0001]/g, ""), part.replace(/[*\u0001]/g, "x"), part.replace(/[*\u0001]/g, ".local")].map((text) => text.replace(/\?/g, "x")))];
}

function representatives(parts) {
  let found = [[]];
  for (const part of parts) found = found.flatMap((rep) => variants(part).map((variant) => [...rep, variant])).slice(0, 32);
  return found;
}

const representativeCache = new WeakMap();

function cachedRepresentatives(key, parts) {
  let found = representativeCache.get(key);
  if (found === undefined) {
    found = representatives(parts);
    representativeCache.set(key, found);
  }
  return found;
}

const intersect = (a, b) => componentMatches(a, b) || componentMatches(b, a) || variants(a).some((name) => componentMatches(b, name)) || variants(b).some((name) => componentMatches(a, name));

function carvedOut(carve, rel) {
  for (const working of carve.working) {
    if (rel.length < working.length || !working.every((part, i) => part === "*" || intersect(part, rel[i]))) continue;
    const after = rel.slice(working.length);
    return !carve.still.some((pattern) => after.length >= pattern.length && pattern.every((part, i) => intersect(part, after[i])));
  }
  return false;
}

function suffixMatches(project, components) {
  const body = withoutGlobstar(project);
  for (let start = 0; start + body.length <= components.length; start += 1) {
    if (!body.every((part, i) => componentMatches(part, components[start + i]))) continue;
    if (body.length < project.length || start + body.length === components.length) return true;
  }
  return false;
}

function literalHow(entry, components) {
  for (const root of entry.trees) {
    if (!startsWithComponents(components, root)) continue;
    if (components.length === root.length) return "root";
    if (entry.carve === null || !carvedOut(entry.carve, components.slice(root.length))) return "below";
  }
  if (entry.specs.some((spec) => patternMatchesComponents(spec, components))) return "exact";
  if (entry.wholes.some((whole) => sameComponents(whole, components))) return "whole";
  if (entry.ancestors.some((ancestor) => sameComponents(ancestor, components))) return "ancestor";
  return entry.projects.some((project) => suffixMatches(project, components)) ? "exact" : null;
}

function projectIntersects(project, pattern) {
  const body = withoutGlobstar(project);
  for (const rep of cachedRepresentatives(project, body)) {
    for (let start = 0; start + rep.length <= pattern.length; start += 1) {
      if (!rep.every((part, i) => componentMatches(pattern[start + i], part))) continue;
      if (body.length < project.length || start + rep.length === pattern.length) return true;
    }
  }
  return false;
}

function patternHow(entry, pattern) {
  for (const root of entry.trees) {
    const ends = matchingPrefixes(pattern, root);
    if (ends[pattern.length]) return "root";
    for (let split = 0; split < pattern.length; split += 1) {
      if (ends[split] && (entry.carve === null || !carvedOut(entry.carve, pattern.slice(split)))) return "below";
    }
  }
  if (entry.specs.some((spec) => cachedRepresentatives(spec, spec).some((rep) => patternMatchesComponents(pattern, rep)))) return "exact";
  if (entry.wholes.some((whole) => patternMatchesComponents(pattern, whole))) return "whole";
  if (entry.ancestors.some((ancestor) => patternMatchesComponents(pattern, ancestor))) return "ancestor";
  return entry.projects.some((project) => projectIntersects(project, pattern)) ? "exact" : null;
}

export function literalMatches(set, components) {
  const found = [];
  const spelled = foldedParts(components);
  for (const entry of set.entries) {
    const how = literalHow(entry, spelled);
    if (how !== null) found.push({ id: entry.id, how, verdict: entry.verdict });
  }
  return found;
}

export function patternMatches(set, alternatives) {
  const found = new Map();
  for (const pattern of foldedPaths(alternatives)) {
    for (const entry of set.entries) {
      const how = patternHow(entry, pattern);
      if (how !== null) found.set(`${entry.id}:${how}`, { id: entry.id, how, verdict: entry.verdict });
    }
  }
  return [...found.values()];
}

const WILD_START = /^[*?[]/;

function hiddenTolerant(parts) {
  return parts.map((part) => (part === "**" || !WILD_START.test(part) ? part : part[0] === "*" ? DYNAMIC_STAR + part.slice(1) : DYNAMIC_STAR));
}

function reaches(pattern, list) {
  for (let length = 0; length <= list.length; length += 1) if (patternMatchesComponents(pattern, list.slice(0, length))) return true;
  return false;
}

function tailReaches(project, components) {
  const body = withoutGlobstar(project);
  for (let length = 1; length <= Math.min(body.length, components.length); length += 1) {
    if (patternMatchesComponents(body.slice(0, length), components.slice(components.length - length))) return true;
  }
  return false;
}

export function reachMatches(set, alternatives) {
  const found = new Map();
  for (const alternative of alternatives) {
    const wide = alternative.pattern ? hiddenTolerant(alternative.components) : alternative.components;
    const components = foldedParts(wide);
    for (const entry of set.entries) {
      const holds = [...entry.trees, ...entry.specs, ...entry.wholes].some((list) => reaches(components, list));
      if (holds || (!alternative.pattern && entry.projects.some((project) => tailReaches(project, components)))) found.set(entry.id, { id: entry.id, how: "reach", verdict: entry.verdict });
    }
    if (alternative.pattern) for (const match of patternMatches(set, [wide])) found.set(match.id, match);
  }
  return [...found.values()];
}
