// Exercise the tile reader and scan controller with a synthetic cartridge.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readTrace} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const bytes = Buffer.alloc(65536);
// Every 256-byte page has a different permutation of all 256 tile IDs.
for (let page = 0; page < 256; ++page) {
  for (let i = 0; i < 256; ++i)
    bytes[page * 256 + i] = i * (page * 2 + 1) + page * 73 + 71;
}
// The bottom-right cell can fetch the very last byte of the same ROM.
assert.equal(bytes[65535], 255);

// Sample one pixel at a time in wrapped world coordinates.
function expected(map, tiles, x, y) {
  const line = map * 1024 + Math.floor(y / 8) * 32;
  let pixels = 0;
  for (let i = 0; i < 8; ++i) {
    const sx = (x + i) % 256;
    const id = bytes[line + Math.floor(sx / 8)];
    const row = bytes[tiles * 2048 + id * 8 + y % 8];
    pixels = 2 * pixels + ((row >> (7 - sx % 8)) & 1);
  }
  return pixels;
}

const dir = mkdtempSync(join(tmpdir(), 'fabrica-tiles-'));
try {
  copyFileSync(new URL('../library/video/tiles.fab', import.meta.url), join(dir, 'tiles.fab'));
  const board = join(dir, 'board.fab');
  const rom = join(dir, 'tiles.rom');
  writeFileSync(rom, bytes);
  writeFileSync(board, [
    'use tiles.fab as tiles',
    'reset 1 input', 'map_bank 6 input', 'tile_bank 5 input', 'scroll_x 8 input', 'scroll_y 8 input',
    'instance scan tiles.TileScan64x32 reset map_bank tile_bank scroll_x scroll_y',
    'screen 8 ram scan.destination scan.destination scan.pixels scan.write'
  ].join('\n'));

  // Change all controls at the boundary and again immediately after it.
  // Suppress the last write with reset, hold reset, then restart mid-scan.
  const changes = new Map([
    [0, {scroll_x: 3, scroll_y: 7}],
    [255, {map_bank: 63, tile_bank: 31, scroll_x: 255, scroll_y: 255}],
    [256, {map_bank: 0, tile_bank: 0, scroll_x: 1, scroll_y: 8}],
    [700, {map_bank: 7, tile_bank: 19, scroll_x: 33, scroll_y: 9}],
    [767, {reset: 1}], [769, {reset: 0}],
    [1030, {reset: 1}], [1031, {reset: 0}]
  ]);
  const args = ['trace', board, '--rom', rom, '--edges', '1040'];
  for (const [edge, pins] of changes) {
    for (const [name, value] of Object.entries(pins))
      args.push('--set', String(edge), name, String(value));
  }
  const {nodes, edges} = readTrace(execFileSync(cli, args));
  const index = Object.fromEntries(nodes.map((n, i) => [n.name, i]));
  const screen = Buffer.alloc(256);
  const controls = {reset: 0, map_bank: 0, tile_bank: 0, scroll_x: 0, scroll_y: 0};
  const defaults = {map_bank: 1, tile_bank: 2, scroll_x: 0, scroll_y: 0};
  let active = defaults, dest = 0;
  function checkScan(phase) {
    assert.equal(phase[index['scan.destination']], dest);
    assert.equal(phase[index['scan.active_map']], active.map_bank);
    assert.equal(phase[index['scan.active_tiles']], active.tile_bank);
    assert.equal(phase[index['scan.active_x']], active.scroll_x);
    assert.equal(phase[index['scan.active_y']], active.scroll_y);
  }
  assert.equal(edges.length, 1040);
  for (const {edge, before, after} of edges) {
    Object.assign(controls, changes.get(edge));
    const write = !controls.reset;
    const boundary = write && dest === 255;
    checkScan(before);
    assert.equal(before[index['scan.write']], Number(write));
    assert.equal(before[index['scan.boundary']], Number(boundary));
    const x = (active.scroll_x + (dest % 8) * 8) % 256;
    const y = (active.scroll_y + Math.floor(dest / 8)) % 256;
    assert.equal(before[index['scan.view.fine']], x % 8);
    for (const [side, sx] of [['left', x], ['right', (x + 8) % 256]]) {
      const address = active.map_bank * 1024 + Math.floor(y / 8) * 32 + Math.floor(sx / 8);
      const id = bytes[address];
      const row = bytes[active.tile_bank * 2048 + id * 8 + y % 8];
      assert.equal(before[index['scan.view.' + side + '_address']], address);
      assert.equal(before[index['scan.view.' + side + '_id']], id);
      assert.equal(before[index['scan.view.' + side + '_row']], row);
    }
    const pixels = expected(active.map_bank, active.tile_bank, x, y);
    assert.equal(before[index['scan.pixels']], pixels);
    assert.equal(after[index.screen], screen[dest]);
    if (write) screen[dest] = pixels;
    if (boundary) active = {...controls};
    if (!write) active = defaults;
    dest = write ? (dest + 1) % 256 : 0;
    checkScan(after);
  }

  const wasm = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
  const {memory, init, step} = new WebAssembly.Instance(wasm).exports;
  const values = new Uint32Array(memory.buffer);
  const media = new Uint8Array(memory.buffer, 2048, bytes.length);
  const ram = new Uint32Array(memory.buffer, media.byteOffset + media.length, 256);
  media.set(bytes);
  init();
  // The requested settings take effect on the scan following this one.
  active = defaults;
  function scan(map, tiles, dx, dy) {
    values[index.map_bank] = map;
    values[index.tile_bank] = tiles;
    values[index.scroll_x] = dx;
    values[index.scroll_y] = dy;
    for (let i = 0; i < 256; ++i) {
      step();
      const x = (active.scroll_x + (i % 8) * 8) % 256;
      const y = (active.scroll_y + Math.floor(i / 8)) % 256;
      assert.equal(ram[i], expected(active.map_bank, active.tile_bank, x, y));
    }
    active = {map_bank: map, tile_bank: tiles, scroll_x: dx, scroll_y: dy};
  }
  for (let bank = 0; bank < 2048; ++bank)
    scan(Math.floor(bank / 32), bank % 32, bank % 256, (bank * 7) % 256);
  for (let offset = 0; offset < 65536; ++offset)
    scan(63, 31, offset % 256, Math.floor(offset / 256));
  scan(0, 0, 0, 0); // Check the last queued viewport.
  console.log('Passed tile scanning at all 65,536 offsets, all 2,048 bank pairs, reset and boundary timing.');
} finally {
  rmSync(dir, {recursive: true, force: true});
}
