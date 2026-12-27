// Compare both phases of the recording, then play all five pickups through
// the same WebAssembly interface as the viewer with a pixel-level oracle.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'samples/sprites/board.fab';
const path = 'samples/sprites/program.rom';
const rom = readFileSync(path);
const {nodes, edges} = readTrace(execFileSync(cli, ['trace', board, '--rom', path,
  '--edges', '1536', '--set', '256', 'right', '1', '--set', '768', 'right', '0',
  '--framebuffer', 'screen', '64', '32'], {maxBuffer: 4 * 1024 * 1024}));
const index = Object.fromEntries(nodes.map((n, i) => [n.name, i]));
const module = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step} = new WebAssembly.Instance(module).exports;
const values = new Uint32Array(memory.buffer);
const stride = signalSlots(nodes.length);
new Uint8Array(memory.buffer, stride * 8, rom.length).set(rom);
// Work RAM precedes the screen bank.
const screen = new Uint32Array(memory.buffer, 8 * stride + rom.length + 256 * 4, 256);
init();
for (const {edge, before, after} of edges) {
  values[index.right] = Number(edge >= 256 && edge < 768);
  step();
  for (let i = 0; i < nodes.length; ++i)
    if (before[i] !== values[stride + i] || after[i] !== values[i])
      assert.fail('WebAssembly differs on ' + nodes[i].name + ' at edge ' + edge);
}
assert.deepEqual(edges.filter(e => e.before[index.collision]).map(e => e.edge), [890, 898, 1146, 1154]);
assert.deepEqual(edges.filter(e => e.before[index['cpu.write']] && e.before[index['cpu.x']] === 0xf2)
  .map(e => [e.edge, e.before[index['cpu.a']]]), [[1057, 2]]);
assert.equal(edges[1023].after[index.hit], 1);
assert.equal(edges[1279].after[index.hit], 0);
assert.equal(edges[1279].after[index.score], 1);

// Each source pixel can be transparent (-1), opaque black (0), or lit (1).
const tiles = rom.subarray(7 * 256);
function paint(plane, x, y) {
  const dx = (x + 64) % 64, dy = (y + 32) % 32;
  if (dx >= 8 || dy >= 8 || !(tiles[plane + dy] & (128 >> dx))) return -1;
  return Number(Boolean(tiles[plane + 8 + dy] & (128 >> dx)));
}
function direction(from, to, size) {
  return Math.sign((to - from + size * 1.5) % size - size / 2);
}

init();
let sx = 8, sy = 12, stage = 1, hit = false, wins = 0;
for (let frame = 0; frame < 150 && wins < 3; ++frame) {
  const playing = stage <= 5;
  const gx = tiles[32 + stage], gy = tiles[40 + stage];
  const dx = direction(sx, gx, 64), dy = direction(sy, gy, 32);
  values[index.left] = Number(dx < 0);
  values[index.right] = Number(dx > 0);
  values[index.up] = Number(dy < 0);
  values[index.down] = Number(dy > 0);
  let overlap = false;
  for (let d = 0; d < 256; ++d) {
    let byte = rom[256 * stage + d], touching = false;
    for (let bit = 0; playing && bit < 8; ++bit) {
      const x = d % 8 * 8 + bit, y = Math.floor(d / 8);
      const ship = paint(0, x - sx, y - sy);
      const gem = paint(16, x - gx, y - gy);
      touching ||= ship >= 0 && gem >= 0;
      const color = ship >= 0 ? ship : gem;
      if (color === 1) byte |= 128 >> bit;
      if (color === 0) byte &= ~(128 >> bit);
    }
    step();
    assert.equal(values[stride + index.collision], Number(touching));
    assert.equal(screen[d], byte, 'frame ' + frame + ', byte ' + d);
    overlap ||= touching;
  }
  // The cartridge cannot poll the first frame until it finishes.
  if (frame > 0) {
    sx = (sx + dx + 64) % 64;
    sy = (sy + dy + 32) % 32;
  }
  if (!playing) ++wins;
  if (hit) ++stage;
  hit = !hit && overlap;
  assert.equal(values[index.ship_x], sx);
  assert.equal(values[index.ship_y], sy);
  assert.equal(values[index.hit], Number(hit));
  assert.equal(values[index.score], stage - 1);
}
assert.equal(wins, 3, 'completion picture must remain stable');
values[index.action] = 1;
step();
assert.equal(values[index.score], 0);
assert.equal(values[index.hit], 0);
assert.equal(values[index.ship_x], 8);
assert.equal(values[index.ship_y], 12);
console.log('Passed sprite replay, five pickups, pixel coverage, completion and restart.');
