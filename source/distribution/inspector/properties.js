// Resolve one observation atomically. Selectors can be shared between
// placements, but a field's width is checked at every use.
function readProperties(properties, query) {
  const values = Object.create(null);
  const readings = new Map();
  for (const { owner, key, selector, bits } of properties) {
    if (!readings.has(selector)) readings.set(selector, query(selector));
    const value = readings.get(selector);
    if (!Number.isInteger(value) || value < 0 || value >= 2 ** bits)
      throw new Error('Invalid reading for ' + owner + '.' + key);
    (values[owner] ??= Object.create(null))[key] = value;
  }
  for (const fields of Object.values(values)) Object.freeze(fields);
  return Object.freeze(values);
}

// Build default Details rows from a checked catalog. A presentation can
// decorate specific rows without knowing how the device stores its state.
function propertyGroups(properties, owner, decorate = () => {}) {
  const groups = new Map();
  for (const property of properties) {
    if (property.owner !== owner) continue;
    const { key, label, group } = property;
    if (!groups.has(group)) groups.set(group, { label: group, fields: [] });
    const field = { key, label, property, read: (state) => state.values[owner][key] };
    groups.get(group).fields.push(decorate(field, property) ?? field);
  }
  return [...groups.values()];
}

if (typeof module !== 'undefined') module.exports = { readProperties, propertyGroups };
