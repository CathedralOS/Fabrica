// Reconstruct the picture from the cartridge, without executing Thumb.
// Compare the road in RAM with every sampled pixel on the next scanline.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'samples/thumb/board.fab', path = 'samples/thumb/road.rom';
const rom = readFileSync(path);
assert.equal(rom.length, 65536);
const sky = Array.from({length: 64 * 240}, (_, i) => rom.readUInt16LE(1024 + i * 2));
const width = 240, height = 160, clocks = 1232, frame = clocks * 228;

function scene(phase, right, boost) {
  const pixels = [...sky];
  for (let i = 0; i < 96; i++) {
    const base = 0x8000 + 16 * (96 * phase + i);
    const lengths = rom.subarray(base, base + 5);
    for (const j of [0, 1, 2, 3, 2, 1, 4]) {
      const color = rom.readUInt16LE(base + 6 + 2 * (j === 4 ? 0 : j));
      assert.ok(lengths[j] > 0 && color < 0x8000);
      pixels.push(...Array(lengths[j] * 2).fill(color));
    }
    assert.equal(pixels.length, (65 + i) * width);
  }
  const sprite = boost ? 0xf000 : 0xe000;
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 48; x++) {
      const color = rom.readUInt16LE(sprite + y * 128 + x * 2);
      if (color) pixels[(y + 120) * width + (right ? 144 : 80) + x] = color;
    }
  }
  return pixels;
}

const pictures = Array.from({length: 16}, (_, phase) => scene(phase, false, false));
const {nodes} = readTrace(execFileSync(cli, ['trace', board, '--rom', path, '--edges', '1']));
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
const stride = signalSlots(nodes.length);
const module = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step, stepHeld} = new WebAssembly.Instance(module).exports;
const after = new Uint32Array(memory.buffer, 0, nodes.length);
const before = new Uint32Array(memory.buffer, stride * 4, nodes.length);
const video = new Uint32Array(memory.buffer, stride * 8 + rom.length, width * height);
new Uint8Array(memory.buffer, stride * 8, rom.length).set(rom);

init();
const expected = [pictures[0], pictures[1], scene(4, true, true), pictures[5]];
const drives = new Map([
  [77394, {stall: 1}], [77403, {stall: 0}],
  [478014, {right: 1, action: 1}], [478080, {right: 0, action: 0}]
]);
let samples = 0, requests = 0, cleared = 0, rows = 0, firstWrite = true;
let latest = 0;
for (let edge = 0; edge < 4 * frame; edge++) {
  if (drives.has(edge)) {
    for (const [name, value] of Object.entries(drives.get(edge))) after[id[name]] = value;
    step();
  } else stepHeld();
  assert.equal(after[id['cpu.fault']], 0);
  const pass = Math.floor(edge / frame), tick = edge % frame;
  const line = Math.floor(tick / clocks), clock = tick % clocks;
  const pulse = tick === 62 * clocks - 1 ? 4 : tick === height * clocks - 1 ? 1 :
    line >= 62 && line < 158 && clock === 1005 ? 2 : 0;
  assert.equal(before[id['lcd.requests']], pulse);
  if (pulse) {
    requests++;
    assert.equal(before[id['irq.pending']], 0);
    assert.equal(after[id['irq.pending']], pulse);
    assert.equal(after[id['irq.line']], 1);
    if (pulse === 2) firstWrite = true;
  }
  if (edge >= 77394 && edge <= 77403) {
    assert.equal(before[id['cpu.address']], 0x04000202);
    assert.equal(before[id['irq.pending']], 2);
    assert.equal(before[id.commit], +(edge === 77403));
  }
  if (before[id['irq.line']] && !after[id['irq.line']]) {
    cleared++;
    assert.equal(before[id.commit], 1);
    assert.equal(before[id['cpu.address']], 0x04000202);
    assert.equal(before[id['cpu.data']] & 255, before[id['irq.pending']]);
  }
  if (before[id.write] && before[id.address] >= sky.length) {
    const y = Math.floor(before[id.address] / width);
    const delay = tick - (y - 2) * clocks - 1005;
    assert.ok(delay > 0 && delay < clocks, 'outside row window at ' + edge);
    latest = Math.max(latest, delay);
    if (firstWrite) {
      assert.equal(before[id.address], (64 + rows % 96) * width);
      firstWrite = false;
      rows++;
    }
  }
  if (before[id.sample]) {
    const pos = samples++ % video.length;
    assert.equal(before[id['screen.dot']], pos % width);
    assert.equal(before[id['screen.line']], Math.floor(pos / width));
    assert.equal(before[id['screen.color']], expected[pass][pos]);
  }
  if (pulse === 1) assert.deepEqual([...video], expected[pass]);
}
assert.equal(samples, 3 * width * height);
assert.equal(rows, 4 * 96);
assert.equal(requests, 4 * 98);
assert.equal(cleared, requests);
console.log('Passed 392 LCD requests and acknowledgements, stalls, steering, boost and three scans. Minimum row margin:',
  clocks - latest, 'clocks.');
