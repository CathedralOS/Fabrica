// Exercise both buses with identical inputs. Only F0 and F1 extend the
// original address map, and their low bits must still follow DisplayBus.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readTrace} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const cycle = (address, value, pins) => ({
  reset: 0, address, data: value ?? 0, write: Number(value != null),
  buttons: 0, boundary: 0, ...pins
});
const x = 0xf0, y = 0xf1;
const cycles = [
  cycle(x, 0xff), cycle(y, 0xe1), cycle(x), cycle(y),
  cycle(0xef, 0xa5), cycle(x, 0x20), cycle(0xef), cycle(y, 0x1f),
  cycle(0xf2, 0xdd), cycle(x), cycle(0xf3, 0xff, {buttons: 31}), cycle(y),
  cycle(x, 0xc0, {boundary: 1}), cycle(y, 0x80), cycle(0xf4, 0, {boundary: 1}),
  cycle(x), cycle(0xf4, 0), cycle(y), cycle(0xff),
  // A reset-edge read sees the old byte while both offsets clear.
  cycle(x, 0x72, {reset: 1}), cycle(y), cycle(x), cycle(0xef),
  cycle(y, 0xb7), cycle(y, 0x55, {reset: 1}), cycle(x), cycle(y)
];

const dir = mkdtempSync(join(tmpdir(), 'fabrica-wide-bus-'));
try {
  for (const file of ['wide.fab', 'display.fab']) {
    copyFileSync(new URL('../library/bus/' + file, import.meta.url), join(dir, file));
  }
  const board = join(dir, 'board.fab');
  writeFileSync(board, [
    'use wide.fab as wide', 'use display.fab as display',
    'reset 1 input', 'address 8 input', 'data 8 input', 'write 1 input',
    'buttons 5 input', 'boundary 1 input',
    'instance bus wide.WideDisplayBus reset address data write buttons boundary',
    'instance ref display.DisplayBus reset address data write buttons boundary',
    'read 8 buf bus.read', 'scroll_x 8 buf bus.scroll_x', 'scroll_y 8 buf bus.scroll_y',
    'page 8 buf bus.page', 'pending 1 buf bus.pending'
  ].join('\n'));
  const args = ['trace', board, '--edges', String(cycles.length)];
  cycles.forEach((pins, i) => {
    for (const [key, value] of Object.entries(pins)) {
      if (value !== cycles[i - 1]?.[key]) args.push('--set', String(i), key, String(value));
    }
  });
  const {nodes, edges} = readTrace(execFileSync(cli, args));
  const index = Object.fromEntries(nodes.map((n, i) => [n.name, i]));
  let sx = 0, sy = 0, read = 0;
  function check(values, where) {
    assert.equal(values[index.scroll_x], sx, where + ' x');
    assert.equal(values[index.scroll_y], sy, where + ' y');
    assert.equal(values[index['ref.scroll_x']], sx & 63, where + ' low x');
    assert.equal(values[index['ref.scroll_y']], sy & 31, where + ' low y');
    assert.equal(values[index.read], read ?? values[index['ref.read']], where + ' read');
    for (const name of ['page', 'pending']) {
      assert.equal(values[index[name]], values[index['ref.' + name]], where + ' ' + name);
    }
  }
  function update({address, data, write, reset}) {
    read = address === x ? sx : address === y ? sy : null;
    if (write && address === x) sx = data;
    if (write && address === y) sy = data;
    if (reset) sx = sy = 0;
  }
  assert.equal(edges.length, cycles.length);
  for (const {edge, before, after} of edges) {
    check(before, 'before ' + edge);
    update(cycles[edge]);
    check(after, 'after ' + edge);
  }

  // Exhaust all offset values and exercise every other address immediately
  // after a scroll access to catch high bits leaking into the next read.
  const wasm = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
  const {memory, init, step} = new WebAssembly.Instance(wasm).exports;
  const values = new Uint32Array(memory.buffer);
  init();
  sx = sy = read = 0;
  function run(pins) {
    for (const [name, value] of Object.entries(pins)) values[index[name]] = value;
    step();
    update(pins);
    check(values, 'Wasm address ' + pins.address + ' data ' + pins.data);
  }
  for (let i = 0; i < 256; ++i) {
    run(cycle(x, i));
    run(cycle(y, 255 - i));
    run(cycle(x));
    run(cycle(i, i ^ 0xa5));
    run(cycle(y));
    run(cycle(i));
  }
  console.log('Passed wide display bus timing, reset, all offsets and all addresses.');
} finally {
  rmSync(dir, {recursive: true, force: true});
}
