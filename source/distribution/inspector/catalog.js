// FIC1 is a count followed by length-delimited Omega Wire CompactBinary
// messages. Validate a complete catalog before exposing any records.
function readComponentCatalog(bytes) {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const records = [];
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
  function field(tag) {
    requireField(uint() === tag, 'expected field ' + tag);
    const length = uint();
    requireField(length <= 96 && (length || tag === 1), 'invalid text length');
    const value = decoder.decode(take(length));
    requireField(!value.includes('\0'), 'NUL in text');
    return value;
  }

  requireField(decoder.decode(take(4)) === 'FIC1', 'unknown format');
  const count = uint();
  // Each row needs a frame prefix, era, four tags and lengths, and at least three text bytes.
  requireField(count > 0 && count <= (limit - cursor) / 13, 'invalid component count');
  for (let index = 0; index < count; index++) {
    const size = uint();
    requireField(size <= 393 && size <= bytes.length - cursor, 'invalid frame length');
    limit = cursor + size;
    requireField(uint() === 0, 'unsupported CompactBinary era');
    const id = field(0);
    const parent = field(1);
    const kind = field(2);
    const label = field(3);
    requireField(cursor === limit, 'unexpected field');
    requireField(!seen.has(id), 'duplicate component ' + id);
    requireField(index === 0 ? !parent : seen.has(parent), 'invalid parent for ' + id);
    seen.add(id);
    records.push(Object.freeze({ id, parent, kind, label }));
    limit = bytes.length;
  }
  requireField(cursor === limit, 'trailing bytes');
  return Object.freeze(records);
}

if (typeof module !== 'undefined') module.exports = { readComponentCatalog };
