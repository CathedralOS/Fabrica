// Exercise the display bus without the processor, renderer or a cartridge.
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

const cycles = [
  cycle(0xf2), cycle(0, 0x35), cycle(0xef, 0xa5), cycle(0xef, 0x5a), cycle(0xef),
  cycle(0xf0, 0xff), cycle(0xf0), cycle(0xf1, 0xf2), cycle(0xf1),
  cycle(0xf2, 0xe7), cycle(0xf2),
  cycle(0xf3, 0xff, {buttons: 17}), cycle(0xf3, null, {buttons: 31}), cycle(0xf3),
  cycle(0xf4, null, {boundary: 1}), cycle(0xf4), cycle(0xf4, 0), cycle(0xf4),
  cycle(0xf4, 0, {boundary: 1}), cycle(0xf4, 0xff, {boundary: 1}),
  cycle(0xf4, 0x80), cycle(0xf4),
  cycle(0xf5, 0xff), cycle(0xf5), cycle(0xff, 0x5a), cycle(0xff),
  // Reset samples the old port or RAM byte and suppresses the attempted store.
  cycle(0, null, {boundary: 1}), cycle(0xf2, 0x77, {reset: 1, boundary: 1}),
  cycle(0xf2), cycle(0xf0), cycle(0xf1), cycle(0xf4),
  cycle(0xef, 0, {reset: 1}), cycle(0xef), cycle(0)
];

// Model only the address map and edge semantics. RAM has 240 usable bytes.
function model() {
  const ram = new Uint8Array(0xf0);
  const defaults = {scroll_x: 0, scroll_y: 0, page: 1, pending: 0};
  const outputs = {read: 0, 'bus.work': 0, ...defaults};
  function step({reset, address, data, write, buttons, boundary}) {
    const ports = [outputs.scroll_x, outputs.scroll_y, outputs.page, buttons, outputs.pending];
    outputs.read = ram[address] ?? ports[address - 0xf0] ?? 0;
    outputs['bus.work'] = ram[address] ?? 0;
    if (reset) {
      Object.assign(outputs, defaults);
      return;
    }
    if (write) {
      if (address < 0xf0) ram[address] = data;
      if (address === 0xf0) outputs.scroll_x = data & 63;
      if (address === 0xf1) outputs.scroll_y = data & 31;
      if (address === 0xf2) outputs.page = data;
      if (address === 0xf4) outputs.pending = 0;
    }
    if (boundary) outputs.pending = 1;
  }
  return {outputs, step};
}

const dir = mkdtempSync(join(tmpdir(), 'fabrica-bus-'));
try {
  copyFileSync(new URL('../library/bus/display.fab', import.meta.url), join(dir, 'display.fab'));
  const board = join(dir, 'board.fab');
  writeFileSync(board, [
    'use display.fab as display',
    'reset 1 input', 'address 8 input', 'data 8 input', 'write 1 input',
    'buttons 5 input', 'boundary 1 input',
    'instance bus display.DisplayBus reset address data write buttons boundary',
    'read 8 buf bus.read', 'scroll_x 6 buf bus.scroll_x', 'scroll_y 5 buf bus.scroll_y',
    'page 8 buf bus.page', 'pending 1 buf bus.pending'
  ].join('\n'));

  const args = ['trace', board, '--edges', String(cycles.length)];
  cycles.forEach((pins, i) => {
    for (const [pin, value] of Object.entries(pins))
      if (value !== cycles[i - 1]?.[pin]) args.push('--set', String(i), pin, String(value));
  });
  const {nodes, edges} = readTrace(execFileSync(cli, args));
  const index = Object.fromEntries(nodes.map((n, i) => [n.name, i]));
  function compare(values, outputs, phase) {
    for (const [name, expected] of Object.entries(outputs))
      assert.equal(values[index[name]], expected, phase + ' ' + name);
  }
  const reference = model();
  assert.equal(edges.length, cycles.length);
  for (const {edge, before, after} of edges) {
    compare(before, reference.outputs, 'before edge ' + edge);
    reference.step(cycles[edge]);
    compare(after, reference.outputs, 'after edge ' + edge);
  }

  // Sweep every address in the compiled circuit, including the reserved ports.
  const wasm = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
  const {memory, init, step} = new WebAssembly.Instance(wasm).exports;
  const values = new Uint32Array(memory.buffer);
  const compiled = model();
  init();
  const run = pins => {
    for (const [pin, value] of Object.entries(pins)) values[index[pin]] = value;
    step();
    compiled.step(pins);
    compare(values, compiled.outputs, 'Wasm address ' + pins.address);
  };
  for (const pins of cycles) run(pins);
  for (let a = 0; a < 256; ++a) run(cycle(a, (a * 37 + 11) & 255));
  for (let a = 255; a >= 0; --a) run(cycle(a, null, {buttons: a & 31}));
  console.log('Passed display bus read timing, register priority, reset and all 256 addresses.');
} finally {
  rmSync(dir, {recursive: true, force: true});
}
