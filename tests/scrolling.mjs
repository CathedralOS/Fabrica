// Drive every button combination through an actual Cpu8 program. Check
// the resulting bus transactions, display RAM and both WebAssembly phases.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const sample = process.argv[3] ?? 'scrolling';
assert.ok(['scrolling', 'tiles'].includes(sample));
const tiled = sample === 'tiles';
const board = 'samples/' + sample + '/board.fab';
const path = 'samples/' + sample + '/program.rom';
const rom = readFileSync(path);
assert.equal(rom.length, 65536);
if (tiled) {
  // The same instructions and addresses drive both types of display.
  const original = readFileSync('samples/scrolling/program.rom');
  assert.deepEqual(rom.subarray(0, 256), original.subarray(0, 256));
  const summer = rom.subarray(1024, 2048), winter = rom.subarray(2048, 3072);
  assert.notDeepEqual(summer, winter);
  for (const id of new Set([...summer, ...winter])) {
    const start = 4096 + 8 * id;
    assert.ok(rom.subarray(start, start + 8).some(Boolean), 'missing pattern for tile ' + id);
  }
} else {
  assert.notDeepEqual(rom.subarray(256, 512), rom.subarray(512, 768));
  assert.ok(rom.subarray(768).every(byte => byte === 0));
}
const module = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step} = new WebAssembly.Instance(module).exports;
const words = new Uint32Array(memory.buffer);
const inputs = ['left', 'right', 'up', 'down', 'action'];
function run(count, events) {
  const args = ['trace', board, '--rom', path, '--edges', String(count), '--framebuffer', 'screen', '64', '32'];
  for (const [edge, name, value] of events) args.push('--set', String(edge), name, String(value));
  const trace = readTrace(execFileSync(cli, args, {maxBuffer: 8 * 1024 * 1024}));
  const index = Object.fromEntries(trace.nodes.map((node, i) => [node.name, i]));
  const stride = signalSlots(trace.nodes.length);
  new Uint8Array(memory.buffer, 8 * stride, rom.length).set(rom);
  init();
  let drive = 0;
  for (const {edge, before, after} of trace.edges) {
    while (events[drive]?.[0] === edge) {
      const [, name, value] = events[drive++];
      words[index[name]] = value;
    }
    step();
    for (let i = 0; i < after.length; ++i) {
      if (words[i] !== after[i] || words[stride+i] !== before[i])
        assert.fail('WebAssembly differs at edge ' + edge + ' signal ' + trace.nodes[i].name);
    }
  }
  assert.equal(drive, events.length);
  return {edges: trace.edges, index};
}

// The picture is an independent array of pixels, with the leftmost pixel
// in the most significant bit. Reference motion uses whole frame coordinates.
const width = tiled ? 256 : 64, height = tiled ? 256 : 32;
function pixelByte(page, x, y, destination) {
  const row = (Math.floor(destination / 8) + y) % height;
  let byte = 0;
  for (let i = 0; i < 8; ++i) {
    const column = ((destination % 8) * 8 + x + i) % width;
    const cell = Math.floor(column / 8);
    let source;
    if (tiled) {
      const id = rom[1024 * page + 32 * Math.floor(row / 8) + cell];
      source = rom[4096 + id * 8 + row % 8];
    } else {
      source = rom[256 * page + 8 * row + cell];
    }
    byte = 2 * byte + ((source >> (7 - column % 8)) & 1);
  }
  return byte;
}

const events = [];
for (let mask = 0; mask < 32; ++mask)
  inputs.forEach((name, bit) => events.push([256 * (mask + 1), name, (mask >> bit) & 1]));
const {edges, index} = run(34 * 256, events);
const screen = Buffer.alloc(256);
let x = 0, y = 0, page = 1;
for (let frame = 0; frame < 34; ++frame) {
  const writes = [];
  for (let i = 0; i < 256; ++i) {
    const {before: b, after: a} = edges[256 * frame + i];
    assert.equal(b[index['scan.destination']], i);
    assert.equal(b[index['scan.boundary']], Number(i === 255));
    assert.equal(b[index['scan.write']], 1);
    const pixels = pixelByte(page, x, y, i);
    assert.equal(b[index['scan.pixels']], pixels);
    assert.equal(a[index.screen], screen[i]);
    screen[i] = pixels;
    if (b[index['cpu.write']]) writes.push([b[index['cpu.x']], b[index['cpu.a']]]);
  }
  if (frame === 0) {
    assert.deepEqual(writes, []);
    continue;
  }
  if (frame > 32) break;
  const mask = frame - 1;
  const expected = [[0xf4, 1], [0, mask]];
  for (const [bit, address, delta] of [[1, 0xf0, -1], [2, 0xf0, 1], [4, 0xf1, -1], [8, 0xf1, 1]]) {
    if (!(mask & bit)) continue;
    const data = ((address === 0xf0 ? x : y) + delta) & 255;
    expected.push([address, data]);
    if (address === 0xf0) x = data % width;
    else y = data % height;
  }
  page = mask & 16 ? 2 : 1;
  expected.push([0xf2, page]);
  assert.deepEqual(writes, expected, 'writes for buttons ' + mask);
}

// Change the buttons between the two LOAD edges. The CPU acts on the
// sampled value. Suppress a store by resetting at the exact write edge.
for (const reset of [false, true]) {
  const changes = [[261, 'right', 1], [262, 'right', 0]];
  if (reset) changes.push([277, 'reset', 1], [278, 'reset', 0]);
  const rows = run(534, changes).edges;
  assert.equal(rows[262].after[index['cpu.a']], 2);
  assert.equal(rows[277].before[index['cpu.write']], Number(!reset));
  assert.equal(rows[277].after[index['io.scroll_x']], Number(!reset));
  assert.equal(rows[277].before[index['scan.write']], Number(!reset));
  assert.equal(rows[511].after[index['scan.active_x']], Number(!reset));
  if (reset) {
    assert.equal(rows[277].after[index['cpu.pc']], 0);
    assert.equal(rows[278].before[index['scan.destination']], 0);
    assert.equal(rows[278].after[index[tiled ? 'io.core.work' : 'io.work']], 2);
    assert.equal(rows[533].after[index['io.pending']], 1);
  }
}
console.log('Passed ' + sample + ' Cpu8 bus transactions, all 32 button combinations, frame latching, reset and WebAssembly replay.');
