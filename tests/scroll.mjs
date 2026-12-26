// Use pixel coordinates as an independent check on the byte-wide circuit.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {readTrace} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'samples/animation/board.fab';
const rom = 'samples/animation/frames.rom';
const bytes = readFileSync(rom);

function expected(frame, destination, dx, dy) {
  const row = (Math.floor(destination / 8) + dy) % 32;
  let word = 0;
  for (let bit = 0; bit < 8; ++bit) {
    const x = (destination * 8 + bit + dx) % 64;
    const source = bytes[frame * 256 + row * 8 + Math.floor(x / 8)];
    word = 2 * word + ((source >> (7 - x % 8)) & 1);
  }
  return word;
}

// Change both offsets while paused on the last byte. Reverse on release,
// then step forward across the end of the cartridge with a different offset.
const args = ['trace', board, '--edges', '772', '--rom', rom];
for (const [edge, levels] of [
  [0, {scroll_x: 13, scroll_y: 7}],
  [255, {pause: 1, scroll_x: 63, scroll_y: 31}],
  [257, {reverse: 1}],
  [259, {pause: 0}],
  [515, {reverse: 0}],
  [516, {scroll_x: 8, scroll_y: 16}],
]) {
  for (const [name, value] of Object.entries(levels))
    args.push('--set', String(edge), name, String(value));
}
const {nodes, edges} = readTrace(execFileSync(cli, args));
const index = Object.fromEntries(nodes.map((n, i) => [n.name, i]));
const screen = Buffer.alloc(256);
for (const {edge, before, after} of edges) {
  const write = edge < 255 || edge >= 259;
  const destination = (edge < 255 ? edge : edge < 259 ? 255 : edge - 4) % 256;
  const frame = edge < 260 || edge >= 516 ? 0 : 255;
  const dx = edge < 255 ? 13 : edge < 516 ? 63 : 8;
  const dy = edge < 255 ? 7 : edge < 516 ? 31 : 16;
  const pixels = expected(frame, destination, dx, dy);
  assert.equal(before[index['reader.address']], frame * 256 + destination);
  assert.equal(before[index['reader.write']], Number(write));
  assert.equal(before[index.pixels], pixels);
  assert.equal(after[index.screen], screen[destination]);
  if (write) screen[destination] = pixels;
}

// Run one complete scan per possible offset. Check each byte committed to RAM.
const wasm = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step} = new WebAssembly.Instance(wasm).exports;
const values = new Uint32Array(memory.buffer);
const media = new Uint8Array(memory.buffer, 2048, bytes.length);
const ram = new Uint32Array(memory.buffer, media.byteOffset + media.length, 256);
media.set(bytes);
init();
for (let offset = 0; offset < 64 * 32; ++offset) {
  const dx = offset % 64;
  const dy = Math.floor(offset / 64);
  values[index.scroll_x] = dx;
  values[index.scroll_y] = dy;
  for (let dest = 0; dest < 256; ++dest) {
    step();
    assert.equal(ram[dest], expected(offset % 256, dest, dx, dy));
  }
}
console.log('Passed scrolling at all 2,048 offsets, boundary pause and bidirectional frame wrap.');
