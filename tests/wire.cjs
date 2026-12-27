// Independent reader and fixture writer for the CLI and viewer tests.
const assert = require('node:assert/strict');

class Reader {
  constructor(bytes, magic = '') {
    this.bytes = bytes;
    this.pos = magic.length;
    assert(bytes.subarray(0, this.pos).equals(Buffer.from(magic)), 'wrong magic');
  }

  uint() {
    let n = 0;
    for (let scale = 1; ; scale *= 128) {
      const byte = this.bytes[this.pos++];
      assert(byte !== undefined && Number.isSafeInteger(scale), 'invalid varuint');
      n += (byte & 127) * scale;
      if (byte < 128) {
        assert(Number.isSafeInteger(n) && (scale === 1 || byte), 'noncanonical varuint');
        return n;
      }
    }
  }

  blob() {
    const length = this.uint(), start = this.pos;
    this.pos += length;
    assert(this.pos <= this.bytes.length, 'truncated blob');
    return this.bytes.subarray(start, this.pos);
  }

  // Each character describes one consecutive field, starting at tag zero.
  record(types) {
    const body = new Reader(this.blob());
    assert.equal(body.uint(), 0, 'record era');
    const fields = Array.from(types, (type, tag) => {
      assert.equal(body.uint(), tag, 'field tag');
      return type === 'b' ? body.blob() : body.uint();
    });
    body.end();
    return fields;
  }

  end() { assert.equal(this.pos, this.bytes.length, 'trailing bytes'); }
}

function unpack(bytes) {
  const r = new Reader(bytes), values = [];
  while (r.pos < bytes.length) values.push(r.uint());
  return values;
}

function uint(n) {
  assert(Number.isSafeInteger(n) && n >= 0);
  const out = [];
  while (n >= 128) {
    out.push((n & 127) | 128);
    n = Math.floor(n / 128);
  }
  return [...out, n];
}

const pack = values => Buffer.from(values.flatMap(uint));
const blob = bytes => Buffer.concat([Buffer.from(uint(bytes.length)), bytes]);

function record(...fields) {
  const chunks = [Buffer.of(0)];
  fields.forEach((field, tag) => chunks.push(Buffer.from(uint(tag)),
    typeof field === 'number' ? Buffer.from(uint(field)) : blob(field)));
  return blob(Buffer.concat(chunks));
}

const signalSlots = count => count <= 256 ? 256 : count <= 1024 ? 1024 : 4096;

// The header embeds the exact circuit. FAB4 widens the four input indices
// to little-endian u16s, moving the literal and name four bytes later.
const ops = ' input const reg rom buf not and or xor add sub shl shr eq lt mux bit ram slice concat mul'.split(' ');
const arity = [0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 1, 4, 1, 2, 2];

function circuit(nodes) {
  assert(nodes.length > 0 && nodes.length <= 4096);
  const wide = nodes.length > 1024, stride = wide ? 48 : 44;
  const bytes = Buffer.alloc(8 + stride * nodes.length);
  bytes.write(wide ? 'FAB4' : nodes.length > 256 ? 'FAB3' : nodes.some(n => n.op === 'ram') ? 'FAB2' : 'FAB1');
  bytes.writeUInt32LE(nodes.length, 4);
  nodes.forEach(({name, op, width, args, literal}, i) => {
    const start = 8 + stride * i, kind = ops.indexOf(op);
    assert(kind > 0 && args.length === arity[kind] && name.length <= 32);
    assert(args.every(a => Number.isInteger(a) && a >= 0 && a < nodes.length));
    bytes.set([name.length, kind, width], start);
    if (wide) {
      args.forEach((a, k) => bytes.writeUInt16LE(a, start + 4 + 2*k));
    } else {
      bytes.set(args.map(a => a & 255), start + 3);
      bytes[start + 7] = args.reduce((high, a, k) => high | ((a >> 8) << (2*k)), 0);
    }
    bytes.writeUInt32LE(literal, start + stride - 36);
    bytes.write(name, start + stride - 32, 'ascii');
  });
  return bytes;
}

function readTrace(bytes) {
  const magic = bytes.subarray(0, 4).toString('latin1');
  assert(['FTR1', 'FTR2', 'FTR3'].includes(magic));
  const r = new Reader(bytes, magic);
  const [fab, count, panel, width, height] = r.record('buuuu');
  const size = fab.readUInt32LE(4), edges = [];
  const wide = size > 1024, stride = wide ? 48 : 44;
  assert(size > 0 && size <= 4096 && fab.length === 8 + stride * size);
  const nodes = Array.from({length: size}, (_, i) => {
    const start = 8 + stride * i, row = fab.subarray(start, start + stride);
    const name = row.toString('ascii', stride - 32, stride - 32 + row[0]);
    const args = Array.from({length: arity[row[1]]}, (_, k) =>
      wide ? row.readUInt16LE(4 + 2*k) : row[3+k] | (((row[7] >> (2*k)) & 3) << 8));
    return {name, width: row[2], op: ops[row[1]], args, literal: row.readUInt32LE(stride - 36)};
  });
  assert.deepEqual(fab, circuit(nodes));
  function readEdge() {
    const [edge, b, a] = r.record('ubb');
    const before = unpack(b), after = unpack(a);
    assert(before.length === size && after.length === size, 'wrong sample size');
    return {edge, before, after};
  }
  const result = {nodes, edges};
  if (panel) result.panel = {signal: panel - 1, width, height};
  else assert(!width && !height, 'dimensions without panel');
  let first = 0;
  if (magic === 'FTR3') {
    const [x, y, enable, start] = r.record('uuuu');
    assert.equal(nodes[panel - 1].width, 15);
    assert.equal(nodes[enable].width, 1);
    assert(0 < width && width <= 1024 && width <= 2 ** nodes[x].width);
    assert(0 < height && height <= 1024 && height <= 2 ** nodes[y].width);
    assert(width * height <= 65536);
    result.panel.raster = {x, y, enable};
    first = start;
  }
  if (magic === 'FTR2' || first) {
    result.previous = readEdge();
    let words = 0;
    for (const node of nodes) {
      if (node.op !== 'ram') continue;
      const bits = nodes[node.args[0]].width;
      assert(bits >= 1 && bits <= 16 && nodes[node.args[1]].width === bits);
      words += 2 ** bits;
    }
    assert(words <= 262144);
    result.words = [];
    do {
      const block = unpack(r.record('b')[0]);
      assert.equal(block.length, Math.min(4096, words - result.words.length));
      result.words.push(...block);
    } while (result.words.length < words);
    let offset = 0;
    for (const node of nodes) {
      if (node.op !== 'ram') continue;
      const depth = 2 ** nodes[node.args[0]].width;
      for (let i = 0; i < depth; i++) assert(result.words[offset++] < 2 ** node.width);
    }
    assert.equal(result.words.length, offset);
    if (magic === 'FTR3') {
      result.pixels = [];
      for (let i = 0; i < width * height; i += 4096) {
        const block = unpack(r.record('b')[0]);
        assert.equal(block.length, Math.min(4096, width * height - i));
        assert(block.every(color => color < 32768));
        result.pixels.push(...block);
      }
    }
  }
  for (let i = 0; i < count; ++i) edges.push(readEdge());
  if (result.previous) assert.equal(edges[0].edge, result.previous.edge + 1);
  if (magic === 'FTR3') assert.equal(edges[0].edge, first);
  r.end();
  return result;
}

function encodeTrace({nodes, edges, panel, previous, words, pixels}) {
  const header = record(circuit(nodes), edges.length, panel ? panel.signal + 1 : 0,
    panel?.width ?? 0, panel?.height ?? 0);
  const sample = ({edge, before, after}) => record(edge, pack(before), pack(after));
  const raster = panel?.raster;
  const chunks = [Buffer.from(raster ? 'FTR3' : previous ? 'FTR2' : 'FTR1'), header];
  if (raster) chunks.push(record(raster.x, raster.y, raster.enable, edges[0].edge));
  if (previous) {
    chunks.push(sample(previous));
    for (let i = 0; i === 0 || i < words.length; i += 4096)
      chunks.push(record(pack(words.slice(i, i + 4096))));
    if (raster) {
      for (let i = 0; i < pixels.length; i += 4096)
        chunks.push(record(pack(pixels.slice(i, i + 4096))));
    }
  }
  return Buffer.concat([...chunks, ...edges.map(sample)]);
}

function readEngine(bytes) {
  const r = new Reader(bytes, 'FEN1');
  const [wasm, media, packed] = r.record('bbb');
  r.end();
  const drives = unpack(packed), inputs = [];
  assert.equal(drives.length % 3, 0);
  for (let i = 0; i < drives.length; i += 3) inputs.push(drives.slice(i, i + 3));
  return {wasm: [...wasm], media: [...media], inputs};
}

function encodeEngine({wasm, media, inputs}) {
  return Buffer.concat([Buffer.from('FEN1'), record(Buffer.from(wasm), Buffer.from(media), pack(inputs.flat()))]);
}

const base64 = bytes => Buffer.from(bytes).toString('base64');

function embedded(html, id) {
  const marker = 'id="' + id + '">';
  const text = html.toString(), start = text.indexOf(marker);
  const end = text.indexOf('</script>', start);
  assert(start >= 0 && end >= 0, 'missing ' + id);
  const lines = text.slice(start + marker.length, end).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  return Buffer.concat(lines.map(line => {
    const bytes = Buffer.from(line, 'base64');
    assert.equal(base64(bytes), line, 'invalid base64');
    return bytes;
  }));
}

module.exports = {readTrace, readEngine, encodeTrace, encodeEngine, embedded, base64, signalSlots};
