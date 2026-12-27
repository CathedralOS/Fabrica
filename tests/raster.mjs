// Independent checks for BGR555 display sampling, snapshot chunks and
// the color test card. All coordinates and pin levels are pre-edge.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {readTrace, encodeTrace, embedded} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const template = 'source/distribution/viewer/index.html';
const fixture = 'tests/raster.fab';
const options = ['--raster', 'color', 'x', 'y', 'enable'];
const pins = [...options, 3, 2];

function invoke(args, valid = true) {
  const result = spawnSync(cli, args.map(String), {maxBuffer: 8 * 1024 * 1024, timeout: 60000});
  if (result.error) throw result.error;
  assert.equal(result.status, valid ? 0 : 1, args.join(' ') + '\n' + result.stderr);
  if (valid) assert.equal(result.stderr.length, 0);
  else {
    assert.equal(result.stdout.length, 0);
    assert.match(result.stderr.toString(), /^fabrica: /);
  }
  return result.stdout;
}

function capture(...args) {
  const bytes = invoke(['trace', ...args]);
  assert.equal(bytes.toString('ascii', 0, 4), 'FTR3');
  const trace = readTrace(bytes);
  assert.deepEqual(bytes, encodeTrace(trace));
  return trace;
}

const drives = [
  [0, 'enable', 1], [0, 'data', 992], [1, 'data', 31744], [1, 'x', 2], [1, 'y', 1],
  [2, 'x', 3], [2, 'data', 32767], [3, 'x', 1], [3, 'enable', 0], [3, 'data', 5],
  [4, 'enable', 1], [4, 'data', 9], [5, 'y', 0xffffffff], [5, 'data', 11],
  [6, 'x', 0xffffffff], [6, 'y', 0], [6, 'data', 1], [7, 'x', 0]
].flatMap(drive => ['--set', ...drive]);
const args = [fixture, ...pins, ...drives, '--edges', 9];
const full = capture(...args);
assert.deepEqual(full.panel, {signal: 4, width: 3, height: 2, raster: {x: 1, y: 2, enable: 3}});
assert.equal(full.pixels, undefined);
assert.deepEqual(embedded(invoke(['trace', ...args, '--viewer', template]), 'trace'), encodeTrace(full));
for (const [start, pixels, ram] of [
  [1, [31, 0, 0, 0, 0, 0], [992, 0]],
  [4, [31, 0, 0, 0, 0, 992], [31744, 32767]],
  [7, [31, 0, 0, 0, 5, 992], [31744, 1]],
  [8, [1, 0, 0, 0, 5, 992], [1, 1]]
]) {
  const cut = capture(...args, '--from', start);
  assert.deepEqual(cut.pixels, pixels);
  assert.deepEqual(cut.words, ram);
  assert.deepEqual(cut.previous, full.edges[start - 1]);
  assert.deepEqual(cut.edges, full.edges.slice(start));
}
const window = [...args, '--last', 1, '--until', 'color', 'before', 'eq', 11, '--after', 1];
const cut = capture(...window);
assert.deepEqual(cut.edges, full.edges.slice(6, 8));
assert.deepEqual(cut.pixels, [31, 0, 0, 0, 5, 992]);
assert.deepEqual(embedded(invoke(['trace', ...window, '--playback', template]), 'trace'), encodeTrace(cut));

// Exercise whole, partial and multiple chunks through the last pixel.
for (const [w, h] of [[1, 1], [64, 64], [241, 17], [1024, 64], [64, 1024]]) {
  const last = capture(fixture, ...options, w, h, '--from', 1, '--edges', 2,
    '--set', 0, 'enable', 1, '--set', 0, 'x', w - 1, '--set', 0, 'y', h - 1);
  assert.equal(last.pixels.length, w * h);
  assert.equal(last.pixels.pop(), 31);
  assert(last.pixels.every(c => c === 0));
}
for (const bad of [
  [...options, 0, 1], [...options, 1, 0], [...options, 1], [...options, 257, 256],
  [...options, 1025, 1], [...options, 1, 1025], [...pins, ...pins],
  [...pins, '--panel', 'color', 5, 3], ['--framebuffer', 'bank', 15, 2, ...pins],
  ['--raster', 'color', 'x', 'addr', 'enable', 1, 3],
  ['--raster', 'color', 'addr', 'y', 'enable', 3, 1],
  ['--raster', 'x', 'x', 'y', 'enable', 3, 2],
  ['--raster', 'color', 'x', 'y', 'data', 3, 2],
  ...[1, 2, 3, 4].map(index => pins.map((arg, j) => j === index ? 'missing' : arg))
]) invoke(['trace', fixture, ...bad], false);

const board = 'samples/gba_lcd/color.fab', rom = 'samples/gba_lcd/chart.rom';
const lcd = [board, '--rom', rom, '--raster', 'color', 'lcd.dot', 'lcd.line', 'sample', 240, 160];
const frame = 280896, chart = readFileSync(rom);
const recording = capture(...lcd, '--from', frame - 8, '--edges', frame + 16);
const id = Object.fromEntries(recording.nodes.map(({name}, i) => [name, i]));
assert.deepEqual(recording.words, []);
assert.equal(recording.pixels.length, 38400);
const wasm = new WebAssembly.Module(invoke(['wasm', board]));
const {memory, init, step} = new WebAssembly.Instance(wasm).exports;
const before = new Uint32Array(memory.buffer, 1024, recording.nodes.length);
new Uint8Array(memory.buffer, 2048, chart.length).set(chart);
init();

function channel(i) {
  const p = i & 255;
  if (p < 64) return 31;
  if (p < 128) return 63 - (p >> 1);
  return p < 192 ? 0 : (p - 192) >> 1;
}
function pixel(x, y, phase) {
  const mask = 128 >> (x % 8);
  if (!(chart[32 * y + (x >> 3)] & mask)) return 4162;
  if (y >= 69 && y < 91) return 32767;
  const p = x + phase;
  return channel(p) | channel(p - 85) << 5 | channel(p + 85) << 10;
}
let count = 0;
for (let i = 0; i < frame + 16; i++) {
  step();
  const x = Math.floor(i % 1232 / 4), y = Math.floor(i / 1232) % 228;
  const valid = x < 240 && y < 160 && i % 4 === 3;
  assert.equal(before[id.sample], +valid);
  if (!valid) continue;
  const color = pixel(x, y, i < frame ? 0 : 8);
  assert.equal(before[id.color], color);
  if (i < frame) assert.equal(recording.pixels[count++], color);
}
assert.equal(count, 38400);
assert.equal(recording.edges[7].after[id.phase], 8);
console.log('Passed raster pins, disabled and offscreen samples, RAM, snapshots, Wire round trips and 38,400 color pixels.');
