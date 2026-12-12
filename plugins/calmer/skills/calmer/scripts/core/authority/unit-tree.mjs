export function childIndex(units) {
  const children = new Map(units.map((unit) => [unit.id, []]));
  for (const unit of units) if (unit.parent !== unit.id) children.get(unit.parent)?.push(unit.id);
  return children;
}
