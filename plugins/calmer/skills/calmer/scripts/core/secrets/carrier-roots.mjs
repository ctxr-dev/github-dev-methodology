import { dirname, join, sep } from "node:path";

const LINKED_WORKTREE = /[\\/]\.git[\\/]worktrees[\\/]/;

function checkoutRoots(ctx) {
  const folders = [];
  for (let dir = ctx.cwd; !folders.includes(dir); dir = dirname(dir)) folders.push(dir);
  for (const dir of folders) {
    let link;
    try {
      link = ctx.stat(join(dir, ".git")).isDirectory() ? "" : (String(ctx.read(join(dir, ".git"))).match(/^gitdir:\s*(.+)$/m)?.[1] ?? "");
    } catch {
      continue;
    }
    const marker = link.search(LINKED_WORKTREE);
    return marker > 0 ? [dir, link.slice(0, marker)] : [dir];
  }
  return [ctx.cwd];
}

function realOrSame(path, ctx) {
  try {
    return ctx.real(path);
  } catch {
    return path;
  }
}

export function insideCarrierRoots(real, ctx) {
  const previews = ctx.block?.home === undefined ? [] : [join(ctx.block.home, "previews")];
  const roots = [...checkoutRoots(ctx), ...previews].map((root) => realOrSame(root, ctx));
  return roots.some((root) => real === root || real.startsWith(root.endsWith(sep) ? root : root + sep));
}
