// Check a whole copy against the bus schedule, then replace the cartridge
// with all 256 colors and exercise a stalled redraw across a frame boundary.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'samples/dma/board.fab', rom = 'samples/dma/scene.rom';
const media = readFileSync(rom);
assert.equal(media.length, 8192);
for (const base of [0, 4096]) {
  const bank = media.subarray(base, base + 4096);
  assert(bank.every((v, i) => i < 2560 && i % 64 < 60 || v === 0));
}
assert(!media.subarray(0, 4096).equals(media.subarray(4096)));

const capture = (...args) => readTrace(execFileSync(cli, ['trace', board, '--rom', rom,
  '--raster', 'color', 'lcd.dot', 'lcd.line', 'lcd.pixel', '240', '160', ...args],
  {maxBuffer: 4 * 1024 * 1024}));
const {nodes, edges} = capture('--edges', '6375', '--set', '7', 'night', '1');
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
const module = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step} = new WebAssembly.Instance(module).exports;
const stride = signalSlots(nodes.length);
const after = new Uint32Array(memory.buffer, 0, nodes.length);
const before = new Uint32Array(memory.buffer, stride * 4, nodes.length);
const cart = new Uint8Array(memory.buffer, stride * 8, media.length);
const ram = new Uint32Array(memory.buffer, stride * 8 + 65536, 4096);
cart.set(media);
init();

let grants = 0, stolen = 0;
for (const {edge, before: pre, after: post} of edges) {
  after[id.night] = Number(edge >= 7);
  step();
  for (let i = 0; i < nodes.length; ++i) {
    assert.equal(before[i], pre[i]);
    assert.equal(after[i], post[i]);
  }
  const clock = (edge - 1) % 1232;
  const fetch = clock < 960 && clock % 4 === 2;
  const busy = edge > 0 && grants < 5120;
  const write = grants % 2 === 1;
  const offset = grants >> 1;
  assert.equal(pre[id['arb.grant0']], +fetch);
  assert.equal(pre[id['arb.grant1']], +(busy && !fetch));
  assert.equal(pre[id.write], +(write && !fetch));
  if (fetch) {
    const row = Math.floor((edge - 1) / (4 * 1232));
    assert.equal(pre[id.address], 0x8000 + row * 64 + (clock >> 4));
    if (busy) ++stolen;
  }
  if (busy) {
    assert.equal(pre[id['dma.address']], (write ? 0x8000 : 0) + offset);
    if (write) assert.equal(pre[id['dma.data']], media[offset]);
    if (!fetch) ++grants;
  }
  assert.equal(post[id['dma.done']], +(edge === 6373));
}
assert.equal(stolen, 1253);
assert.equal(grants, 5120);
assert.deepEqual([...ram], [...media.subarray(0, 4096)]);

const frame = 280896;
// A second launch latches night. Stall on its first write until the LCD
// has fetched several day pixels. The old RAM must remain visible.
const delay = 51;
const segment = capture('--set', String(frame), 'night', '1',
  '--set', String(frame + 2), 'stall', '1', '--set', String(frame + delay), 'stall', '0',
  '--from', String(frame + delay), '--edges', String(frame + delay + 6));
assert.deepEqual(segment.words, [...ram]);
assert.equal(segment.edges[0].before[id['dma.data']], media[4096]);
assert.equal(segment.edges[0].before[id['arb.grant0']], 1);
assert.equal(segment.edges[1].before[id.write], 1);
assert.equal(segment.edges[1].before[id['dma.data']], media[4096]);

// Use consecutive visible codes without row padding in the test pattern.
for (let i = 0; i < 4096; ++i) {
  cart[i] = (i >> 6) * 60 + i % 64;
  cart[i + 4096] = 255 - cart[i];
}
init();
function expand(byte) {
  const repeat = n => n * 4 + Math.floor(n / 2);
  return repeat(byte & 7) + 32 * repeat((byte >> 3) & 7) + 1024 * Math.round((byte >> 6) * 31 / 3);
}
let pixels = 0;
for (let edge = 0; edge <= 2 * frame; ++edge) {
  after[id.night] = +(edge === frame);
  after[id.stall] = +(edge >= frame + 2 && edge < frame + delay);
  step();
  const t = (edge - 1) % frame, clock = t % 1232, y = Math.floor(t / 1232);
  const pixel = clock % 4 === 3 && clock < 960 && y < 160;
  assert.equal(before[id['lcd.pixel']], +pixel);
  if (!pixel) continue;
  const x = clock >> 2, address = (y >> 2) * 64 + (x >> 2);
  // The LCD wins edge frame + 51. DMA writes bytes 0, 1, 2 and 3
  // at +52, +54, +57 and +60. Dot 14 reads byte 3 too soon (+59),
  // dot 15 sees the new data (+63) and the copy stays ahead after that.
  const day = edge <= frame || (y === 0 && x < 15);
  assert.equal(before[id.color], expand(cart[(day ? 0 : 4096) + address]));
  ++pixels;
}
assert.equal(pixels, 76800);
assert.deepEqual([...ram.slice(0, 2560)], [...cart.slice(4096, 6656)]);
console.log('Passed DMA contention, held writes, day and night banks, all 256 colors and 76,800 LCD pixels.');
