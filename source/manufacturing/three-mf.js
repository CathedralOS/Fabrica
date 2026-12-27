// Revolve closed [z, radius] profiles in millimeters around +Z for an upright print.
function print3mf(parts) {
  const sides = 96;
  const margin = 6000;
  const unit = 1000; // Integer micrometers for profile tests and bed placement.

  function nameAttribute(name) {
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      /[^\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(name)
    ) {
      throw new Error('Expected a nonempty XML part name');
    }
    return name
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  }

  function turn(a, b, c) {
    return Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  }

  function intersects(a, b, c, d) {
    for (const axis of [0, 1]) {
      if (
        Math.max(a[axis], b[axis]) < Math.min(c[axis], d[axis]) ||
        Math.max(c[axis], d[axis]) < Math.min(a[axis], b[axis])
      )
        return false;
    }
    return turn(a, b, c) * turn(a, b, d) <= 0 && turn(c, d, a) * turn(c, d, b) <= 0;
  }

  function checkedProfile(profile) {
    if (!Array.isArray(profile) || profile.length < 3)
      throw new Error('Expected a closed profile with at least three points');
    let bottom = Infinity;
    for (const p of profile) {
      if (
        !Array.isArray(p) ||
        p.length !== 2 ||
        !Number.isFinite(p[0]) ||
        !Number.isFinite(p[1]) ||
        p[1] <= 0
      ) {
        throw new Error('Expected finite [z, radius] pairs with positive radii');
      }
      bottom = Math.min(bottom, p[0]);
    }
    // Stay within exact integer cross products and keep adjacent micrometers
    // distinct when a slicer converts each vertex to single precision.
    const points = profile.map(([z, r]) => [Math.round((z - bottom) * unit), Math.round(r * unit)]);
    const count = points.length;
    let area = 0;
    for (let i = 0; i < count; i++) {
      const a = points[i],
        b = points[(i + 1) % count],
        c = points[(i + 2) % count];
      if (a[0] > 2 ** 22 || a[1] > 2 ** 22 || !a[1]) throw new Error('Profile outside micrometer resolution');
      if (a[0] === b[0] && a[1] === b[1]) throw new Error('Degenerate profile edge');
      if (turn(a, b, c) === 0 && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0) {
        throw new Error('Overlapping profile edges');
      }
      for (let j = i + 2; j < count; j++) {
        if (i === 0 && j === count - 1) continue;
        if (intersects(a, b, points[j], points[(j + 1) % count]))
          throw new Error('Self-intersecting profile');
      }
      area += a[1] * b[0] - b[1] * a[0];
    }
    if (area <= 0) throw new Error('Profile must run up the outside and down the inside');
    return points;
  }

  const circle = Array.from({ length: sides }, (_, j) => {
    const angle = (j * 2 * Math.PI) / sides;
    return [Math.cos(angle), Math.sin(angle)];
  });
  function mesh(points) {
    const vertices = [],
      triangles = [];
    for (const [i, [z, r]] of points.entries()) {
      for (const [j, [cos, sin]] of circle.entries()) {
        const x = Math.round(r * cos * 1000) / 1e6,
          y = Math.round(r * sin * 1000) / 1e6;
        vertices.push(`<vertex x="${x}" y="${y}" z="${z / unit}"/>`);
        // The angular tangent crossed with the profile tangent points out.
        // Wrap both indices so the seams share vertices and edges.
        const ring = i * sides,
          next = ((i + 1) % points.length) * sides,
          k = (j + 1) % sides;
        triangles.push(
          `<triangle v1="${ring + j}" v2="${ring + k}" v3="${next + j}"/>`,
          `<triangle v1="${ring + k}" v2="${next + k}" v3="${next + j}"/>`,
        );
      }
    }
    return `<mesh><vertices>${vertices.join('')}</vertices><triangles>${triangles.join('')}</triangles></mesh>`;
  }

  if (!Array.isArray(parts) || !parts.length) throw new Error('Expected at least one part');
  const objects = [],
    items = [];
  let left = margin;
  for (const [i, part] of parts.entries()) {
    const id = i + 1;
    const name = nameAttribute(part?.name);
    const points = checkedProfile(part.profile);
    const radius = points.reduce((largest, p) => Math.max(largest, p[1]), 0);
    const x = (left + radius) / unit,
      y = (margin + radius) / unit;
    left += radius * 2 + margin;
    objects.push(`<object id="${id}" type="model" name="${name}">${mesh(points)}</object>`);
    items.push(`<item objectid="${id}" transform="1 0 0 0 1 0 0 0 1 ${x} ${y} 0"/>`);
  }
  const declaration = '<?xml version="1.0" encoding="UTF-8"?>';
  const model =
    declaration +
    '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">' +
    `<resources>${objects.join('')}</resources><build>${items.join('')}</build></model>`;
  const types =
    declaration +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
  const rels =
    declaration +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="r1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>';
  return zip([
    ['[Content_Types].xml', types],
    ['_rels/.rels', rels],
    ['3D/3dmodel.model', model],
  ]);

  // ZIP32, stored entries, ASCII paths and a fixed DOS date (1980-01-01).
  function zip(files) {
    const encoder = new TextEncoder();
    const entries = files.map(([name, text]) => ({ path: encoder.encode(name), data: encoder.encode(text) }));
    const length = entries.reduce((n, e) => n + 30 + 46 + 2 * e.path.length + e.data.length, 22);
    if (length > 0xffffffff) throw new Error('Model exceeds ZIP32 size limit');
    const out = new Uint8Array(length),
      view = new DataView(out.buffer);
    let offset = 0;
    function u16(n) {
      view.setUint16(offset, n, true);
      offset += 2;
    }
    function u32(n) {
      view.setUint32(offset, n, true);
      offset += 4;
    }
    function write(bytes) {
      out.set(bytes, offset);
      offset += bytes.length;
    }
    function header(entry) {
      u16(20);
      u16(0);
      u16(0);
      u16(0);
      u16(33);
      u32(entry.crc);
      u32(entry.data.length);
      u32(entry.data.length);
      u16(entry.path.length);
      u16(0);
    }
    for (const entry of entries) {
      let crc = -1;
      for (const byte of entry.data) {
        crc ^= byte;
        for (let b = 0; b < 8; b++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
      entry.crc = ~crc;
      entry.start = offset;
      u32(0x04034b50);
      header(entry);
      write(entry.path);
      write(entry.data);
    }
    const directory = offset;
    for (const entry of entries) {
      u32(0x02014b50);
      u16(20);
      header(entry);
      u16(0);
      u16(0);
      u16(0);
      u32(0);
      u32(entry.start);
      write(entry.path);
    }
    const size = offset - directory;
    u32(0x06054b50);
    u16(0);
    u16(0);
    u16(entries.length);
    u16(entries.length);
    u32(size);
    u32(directory);
    u16(0);
    return out;
  }
}

if (typeof module !== 'undefined') module.exports = { print3mf };
