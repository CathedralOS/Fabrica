// One identity per placed component. Labels, local port names and sheet
// geometry can repeat across instances. Keep parent links off project data.
function indexComponents(root, sheets) {
  const components = new Map();
  const parents = new Map();
  const sheetFor = (id) => Object.hasOwn(sheets, id) && sheets[id];
  const parentOf = (id) => parents.get(id);
  function index(node, parent) {
    if (typeof node.id !== 'string' || !node.id) throw new Error('Missing component ID');
    if (components.has(node.id)) throw new Error('Duplicate component ID ' + node.id);
    components.set(node.id, node);
    if (parent) parents.set(node.id, parent);
    for (const child of node.children || []) index(child, node.id);
  }
  index(root);
  if (!sheetFor(root.id)) throw new Error('Missing overview for ' + root.id);
  function scopeFor(id) {
    if (!components.has(id)) throw new Error('Unknown component ' + id);
    while (!sheetFor(id)) id = parentOf(id);
    return id;
  }
  const nets = new Map();
  for (const [owner, sheet] of Object.entries(sheets)) {
    if (!components.has(owner)) throw new Error('Unknown sheet owner ' + owner);
    for (const { id } of sheet.blocks) {
      const parent = parentOf(id);
      if (!parent || scopeFor(parent) !== owner) throw new Error('Misplaced block ' + id + ' in ' + owner);
    }
    nets.set(owner, new Set(sheet.wires.map((wire) => wire.net).filter(Boolean)));
  }
  for (const [owner, sheet] of Object.entries(sheets)) {
    const local = new Set();
    for (const { id, net } of sheet.ports || []) {
      if (!id || local.has(id)) throw new Error('Invalid port ' + id + ' on ' + owner);
      local.add(id);
      const parent = parentOf(owner);
      if (!parent || !nets.get(scopeFor(parent)).has(net))
        throw new Error('Unbound port ' + id + ' on ' + owner);
    }
  }
  return { root, components, sheets, parentOf, scopeFor, sheetFor };
}
