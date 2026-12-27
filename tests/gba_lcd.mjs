// Compare every LCD clock with a raster model, and both Wasm phases with
// independent native trace windows around the main timing transitions.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'samples/gba_lcd/board.fab';
const rom = 'samples/gba_lcd/chart.rom';
const chart = readFileSync(rom);
assert.equal(chart.length, 8192);

const line = 1232, frame = line * 228;
const restart = frame + 130;
const changes = new Map([
  [0, {compare: 1}],
  [64, {invert: 1}], // no tearing within this frame
  [400, {compare: 0}], [800, {compare: 1}],
  [line + 5, {compare: 159}], [160 * line + 1, {compare: 160}],
  [227 * line - 2, {compare: 227}], [frame - 1, {compare: 0}],
  [frame, {invert: 0}], // the first word of the next frame is still inverted
  [frame + 127, {reset: 1}], // suppress a write on its last pixel
  [restart, {reset: 0, compare: 255}],
  [restart + frame - 1, {reset: 1, invert: 1}] // suppress a frame pulse
]);

function trace(start, end) {
  const args = ['trace', board, '--rom', rom, '--from', String(start), '--edges', String(end),
    '--framebuffer', 'screen', '240', '160'];
  for (const [edge, pins] of changes) {
    if (edge >= end) break;
    for (const [name, value] of Object.entries(pins))
      args.push('--set', String(edge), name, String(value));
  }
  const result = readTrace(execFileSync(cli, args));
  assert.equal(result.edges.length, end - start);
  assert.equal(result.edges[0].edge, start);
  assert.equal(result.edges.at(-1).edge, end - 1);
  return result;
}

const windows = [
  trace(0, line + 8),
  trace(160 * line - 300, 160 * line + 8),
  trace(227 * line - 8, restart + 66)
];
const nodes = windows[0].nodes;
const index = Object.fromEntries(nodes.map((n, i) => [n.name, i]));
const reference = new Map(), snapshots = new Map();
for (const window of windows) {
  assert.deepEqual(window.panel, {signal: index.screen, width: 240, height: 160});
  if (window.edges[0].edge) {
    snapshots.set(window.edges[0].edge, window.words);
    reference.set(window.previous.edge, window.previous);
  }
  for (const row of window.edges) reference.set(row.edge, row);
}

const wasm = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step} = new WebAssembly.Instance(wasm).exports;
const slots = signalSlots(nodes.length);
const after = new Uint32Array(memory.buffer, 0, slots);
const before = new Uint32Array(memory.buffer, slots * 4, slots);
new Uint8Array(memory.buffer, slots * 8, chart.length).set(chart);
const ram = new Uint32Array(memory.buffer, slots * 8 + 65536, 4096);
init();

const pins = {compare: 0, reset: 0, invert: 0};
const screen = new Uint32Array(4096);
let tick = 0, inverted = 0, word = 0, address = 0;
for (let edge = 0; edge < restart + frame; ++edge) {
  if (changes.has(edge)) {
    Object.assign(pins, changes.get(edge));
    for (const [name, value] of Object.entries(pins)) after[index[name]] = value;
  }
  if (snapshots.has(edge)) assert.deepEqual(snapshots.get(edge), Array.from(screen));
  step();
  const row = reference.get(edge);
  if (row) {
    for (let i = 0; i < nodes.length; ++i) {
      assert.equal(before[i], row.before[i], edge + ' before ' + nodes[i].name);
      assert.equal(after[i], row.after[i], edge + ' after ' + nodes[i].name);
    }
  }

  const clock = tick % line, y = Math.floor(tick / line), x = Math.floor(clock / 4);
  const visible = !pins.reset && y < 160 && x < 240;
  const pixel = visible && clock % 4 === 3;
  const write = pixel && x % 16 === 15;
  const boundary = !pins.reset && tick === frame - 1;
  assert.equal(before[index['lcd.clock']], clock);
  assert.equal(before[index['lcd.dot']], x);
  assert.equal(before[index['lcd.line']], y);
  assert.equal(before[index['lcd.match']], Number(y === pins.compare));
  assert.equal(before[index['lcd.visible']], Number(visible));
  assert.equal(before[index['lcd.pixel']], Number(pixel));
  assert.equal(before[index['lcd.hblank']], Number(clock >= 1006));
  assert.equal(before[index['lcd.vblank']], Number(y >= 160 && y < 227));
  assert.equal(before[index['lcd.frame']], Number(boundary));
  assert.equal(before[index.write], Number(write));
  assert.equal(after[index.screen], screen[address]); // synchronous read before write
  if (pixel) {
    const byte = chart[y * 32 + Math.floor(x / 8)];
    const ink = ((byte >> (7 - x % 8)) & 1) ^ inverted;
    assert.equal(before[index.ink], ink);
    word = ((word << 1) | ink) & 0xffff;
  }
  if (write) {
    assert.equal(address, y * 15 + Math.floor(x / 16));
    const packed = chart.readUInt16BE(y * 32 + Math.floor(x / 16) * 2);
    screen[address] = packed ^ (inverted ? 0xffff : 0);
    assert.equal(ram[address], screen[address]);
    ++address;
  }
  if (tick === frame - 1) assert.equal(address, 2400);
  if (boundary || pins.reset) {
    assert.deepEqual(ram, screen);
    address = 0;
  }
  if (boundary) inverted = pins.invert;
  if (pins.reset) word = inverted = 0;
  tick = pins.reset ? 0 : (tick + 1) % frame;
  assert.equal(after[index.inverted], inverted);
  assert.equal(after[index.index], address);
  assert.equal(after[index.word], word);
  assert.equal(after[index['lcd.line']], Math.floor(tick / line));
  assert.equal(after[index['lcd.clock']], tick % line);
}
console.log('Passed 280,896-clock LCD timing, line match, blanking, all 2,400 words, frame rollover and reset.');
