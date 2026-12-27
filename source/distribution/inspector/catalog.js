// FIC2 extends the FIC1 component table with a second table of properties.
// Validate every CompactBinary frame before exposing either table.
function readInspectionCatalog(bytes) {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const seen = new Set();
  let cursor = 0;
  let limit = bytes.length;
  function requireField(ok, reason) {
    if (!ok) throw new Error('Component catalog byte ' + cursor + ': ' + reason);
  }
  function take(count) {
    requireField(count <= limit - cursor, 'truncated field');
    const start = cursor;
    cursor += count;
    return bytes.subarray(start, cursor);
  }
  function uint() {
    let value = 0;
    for (let scale = 1; scale <= 2 ** 28; scale *= 128) {
      requireField(cursor < limit, 'truncated integer');
      const byte = bytes[cursor++];
      value += (byte & 127) * scale;
      if (byte < 128) {
        requireField(scale === 1 || byte !== 0, 'noncanonical integer');
        return value;
      }
    }
    throw new Error('Component catalog integer exceeds the addressable input');
  }
  function tagNumber(tag) {
    requireField(uint() === tag, 'expected field ' + tag);
  }
  function text(tag, optional = false) {
    tagNumber(tag);
    const length = uint();
    requireField(length <= 96 && (length || optional), 'invalid text length');
    const value = decoder.decode(take(length));
    requireField(!value.includes('\0'), 'NUL in text');
    return value;
  }

  function frame(max, read) {
    const size = uint();
    requireField(size <= max && size <= bytes.length - cursor, 'invalid frame length');
    limit = cursor + size;
    requireField(uint() === 0, 'unsupported CompactBinary era');
    const record = read();
    requireField(cursor === limit, 'unexpected field');
    limit = bytes.length;
    return Object.freeze(record);
  }

  function component() {
    const id = text(0);
    const parent = text(1, true);
    const kind = text(2);
    const label = text(3);
    requireField(!seen.has(id), 'duplicate component ' + id);
    requireField(seen.size === 0 ? !parent : seen.has(parent), 'invalid parent for ' + id);
    seen.add(id);
    return { id, parent, kind, label };
  }
  const keys = new Set();
  function property() {
    const owner = text(0);
    const key = text(1);
    const group = text(2);
    const label = text(3);
    tagNumber(4);
    const selector = uint();
    tagNumber(5);
    const bits = uint();
    requireField(selector <= 0xffffffff, 'invalid selector');
    requireField(bits >= 1 && bits <= 31, 'invalid bit width');
    requireField(seen.has(owner), 'unknown owner ' + owner);
    // NUL cannot occur in either field.
    const identity = owner + '\0' + key;
    requireField(!keys.has(identity), 'duplicate property ' + key + ' on ' + owner);
    keys.add(identity);
    return { owner, key, group, label, selector, bits };
  }

  const format = decoder.decode(take(4));
  requireField(format === 'FIC1' || format === 'FIC2', 'unknown format');
  const count = uint();
  // A component needs 13 bytes including framing, with only the root parent empty.
  requireField(count > 0 && count <= (limit - cursor) / 13, 'invalid component count');
  const components = [];
  for (let i = 0; i < count; i++) components.push(frame(393, component));
  const properties = [];
  if (format === 'FIC2') {
    const total = uint();
    // Four required text fields and two tagged scalars (up to 5 + 1 value bytes).
    requireField(total <= (limit - cursor) / 18, 'invalid property count');
    for (let i = 0; i < total; i++) properties.push(frame(401, property));
  }
  requireField(cursor === limit, 'trailing bytes');
  return Object.freeze({ components: Object.freeze(components), properties: Object.freeze(properties) });
}

function readComponentCatalog(bytes) {
  return readInspectionCatalog(bytes).components;
}

if (typeof module !== 'undefined') module.exports = { readComponentCatalog, readInspectionCatalog };
