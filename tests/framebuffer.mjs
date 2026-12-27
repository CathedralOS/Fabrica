// Compare the synchronous display against a direct cartridge lookup.
// The panel keeps the old image while a whole new image is written to RAM.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {readTrace, encodeTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'samples/framebuffer/board.fab', rom = 'samples/framebuffer/lake.rom';
const lake = readFileSync(rom), frame = 280896, blank = 160 * 1232, size = 240 * 160;
assert.equal(lake.length, 65536);
function picture(phase, dusk) {
  const palette = dusk ? 0xfe00 : 0xfc00;
  return Array.from({length: size}, (_, i) => {
    const y = Math.floor(i / 240), x = i % 240;
    const shift = lake[0xc000 + phase * 256 + y];
    assert(shift <= 15);
    const entry = lake[y * 256 + x + shift];
    return lake[palette + entry] + 256 * lake[palette + entry + 256];
  });
}

const day = picture(0, false), dusk = picture(1, true);
assert.notDeepEqual(picture(0, true), dusk);
const bytes = execFileSync(cli, ['trace', board, '--rom', rom, '--raster',
  'screen.color', 'screen.dot', 'screen.line', 'screen.pixel', '240', '160',
  '--from', String(frame), '--edges', String(frame + 1232), '--set', String(blank), 'dusk', '1']);
const recording = readTrace(bytes);
assert.deepEqual(encodeTrace(recording), bytes);
assert.deepEqual(recording.pixels, day);
assert.deepEqual(recording.words.slice(0, size), dusk);
assert.equal(recording.words.length, 65536);
assert.ok(recording.words.slice(size).every(value => value === 0));

const {nodes, edges} = recording;
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
const stride = signalSlots(nodes.length);
const wasm = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step} = new WebAssembly.Instance(wasm).exports;
const before = new Uint32Array(memory.buffer, stride * 4, nodes.length);
const after = new Uint32Array(memory.buffer, 0, nodes.length);
const vram = new Uint32Array(memory.buffer, stride * 8 + 65536, 65536);
new Uint8Array(memory.buffer, stride * 8, lake.length).set(lake);
init();

// Request dusk at the first blanking edge. Pause the next redraw,
// then resume with the day palette and the third wave position.
const images = [day, dusk, dusk, picture(2, false)];
let writes = 0, pixels = 0;
for (let edge = 0; edge < 3 * frame + blank; edge++) {
  after[id.dusk] = +(edge >= blank && edge < frame + 1232);
  after[id.pause] = +(edge === frame + blank);
  step();
  const number = Math.floor(edge / frame), t = edge % frame;
  const y = Math.floor(t / 1232), x = (t % 1232) >> 2;
  const visible = y < 160 && x < 240;
  const pixel = visible && t % 4 === 3;
  assert.equal(before[id['screen.pixel']], +pixel);
  assert.equal(before[id['screen.read']], visible ? y * 240 + x : 0);
  if (pixel) {
    assert.equal(before[id['screen.color']], images[number][y * 240 + x]);
    ++pixels;
  }
  const first = edge < size ? 0 : number * frame + blank + 1;
  const offset = edge - first;
  const write = number !== 1 && offset >= 0 && offset < size;
  assert.equal(before[id.write], +write);
  if (write) {
    assert.equal(before[id.address], offset);
    assert.equal(vram[offset], images[first === 0 ? 0 : number + 1][offset]);
    ++writes;
  }
  if (number === 1 && t < edges.length) {
    for (let i = 0; i < nodes.length; ++i) {
      assert.equal(before[i], edges[t].before[i]);
      assert.equal(after[i], edges[t].after[i]);
    }
  }
}
assert.equal(writes, size * 3);
assert.equal(pixels, size * 4);
assert.ok(vram.subarray(size).every(v => v === 0));
after[id.reset] = 1;
step();
assert.equal(before[id.write], 0);
assert.deepEqual([...vram.slice(0, size)], images[3]);
after[id.reset] = 0;
step();
assert.equal(before[id.address], 0);
assert.equal(vram[0], day[0]);
assert.equal(before[id.write], 1);
console.log('Passed four LCD frames, three VRAM fills, independent display snapshots, pause and reset.');
