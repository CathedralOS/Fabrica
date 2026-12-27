// Drive the status ports while the real framebuffer scanner runs.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'tests/gba_status.fab';
const line = 1232, frame = 228 * line, hidden = 160 * line, last = 227 * line;
const base = 0x04000000;
const read = (offset = 4) => ({reset: 0, address: base + offset, byte: 0, data: 0, write: 0});
const store = (data, offset = 4, byte = 0) => ({...read(offset), byte, data, write: 1});
const idle = read();
const restart = frame + 1006;
const end = restart + 1012;
const changes = new Map([
  // Already matching at reset. Enabling the IRQ alone must not request it.
  [0, store(0xff)], [1, store(0xffff)], [2, store(0xab00, 5, 1)], [3, store(0xab00, 5, 1)],
  [4, store(0xff00, 4, 1)], [5, store(0xcd02, 5, 1)],
  // Move the target onto line zero while enabling, then while disabling.
  [6, store(0x38)], [7, store(1, 5, 1)], [8, store(0)], [9, store(0xff38)],
  [10, {...store(0, 5, 1), write: 0}], [11, store(0x0138, 5)],
  [12, store(0xffff, 6)], [13, store(0x00ff, 7, 1)], [14, read(3)],
  [15, store(0, 8)], [16, store(0, 4 - base)], [17, store(0, 0x10004)],
  // Disable exactly on HBlank entry, then re-enable during HBlank.
  [1005, store(0x28, 4, 1)], [1006, store(0x38, 4, 1)],
  // Miss a match on entry to line 1 and create it a few clocks later.
  [line - 1, store(0, 5, 1)], [line, read(6)], [line + 1, read(7)],
  [line + 3, store(1, 5, 1)], [line + 4, store(1, 5, 1)],
  [2 * line - 1, store(2, 5, 1)], // remains matched across the transition
  [2 * line, store(0xa038)],
  // Simultaneous VBlank and VCOUNT. Both see the old enables.
  [hidden - 1, store(0x10, 4, 1)], [hidden, store(0x38, 4, 1)],
  [hidden + 1, store(0xffff, 6)], [hidden + 2, read(7)], [hidden + 3, store(227, 5, 1)],
  [last, read(6)], [last + 2, store(0, 5, 1)], [frame - 1, read(7)], [frame, read(6)],
  // Reset on HBlank entry with a write pending. Enable on the following
  // HBlank entry and reset again while blanking with a nonmatching target.
  [restart - 1, {...store(0xffff), reset: 1}], [restart + 1005, store(0xff38)],
  [restart + 1007, {...store(0x38), reset: 1}]
]);

function window(start, stop) {
  const args = ['trace', board, '--from', String(start), '--edges', String(stop)];
  let previous;
  for (let edge = 0; edge < stop; ++edge) {
    const pins = changes.get(edge) ?? idle;
    if (pins === previous) continue;
    for (const [name, value] of Object.entries(pins))
      if (value !== previous?.[name]) args.push('--set', String(edge), name, String(value));
    previous = pins;
  }
  const result = readTrace(execFileSync(cli, args, {maxBuffer: 16 * 1024 * 1024}));
  assert.equal(result.edges.length, stop - start);
  assert.equal(result.edges[0].edge, start);
  return result;
}

const first = window(0, 2 * line + 3);
const reference = new Map();
for (const segment of [first, window(hidden - 8, hidden + line), window(last - 8, end)])
  for (const row of segment.edges) reference.set(row.edge, row);
const index = Object.fromEntries(first.nodes.map((n, i) => [n.name, i]));
const wasm = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step} = new WebAssembly.Instance(wasm).exports;
const slots = signalSlots(first.nodes.length);
const after = new Uint32Array(memory.buffer, 0, slots);
const before = new Uint32Array(memory.buffer, 4 * slots, slots);
init();

// Derive all three requests from rising live flags, including changes
// caused by stores. Only the old control bits can admit an interrupt.
function flags(tick, control) {
  const y = Math.floor(tick / line);
  return (y >= 160 && y < 227 ? 1 : 0) | (tick % line >= 1006 ? 2 : 0) | (y === control >>> 8 ? 4 : 0);
}
let tick = 0, control = 0;
function check(values, pins, edge) {
  const port = Math.floor((pins.address - base - 4) / 2);
  const live = flags(tick, control), status = control | live;
  const y = Math.floor(tick / line);
  const nextTick = pins.reset ? 0 : (tick + 1) % frame;
  let next = control;
  if (pins.reset) next = 0;
  else if (pins.write && port === 0) {
    if (!pins.byte) next = pins.data;
    else if (pins.address & 1) next = (control & 255) | ((pins.data & 255) << 8);
    else next = (control & 0xff00) | (pins.data & 255);
    next &= 0xff38;
  }
  const rising = flags(nextTick, next) & ~live;
  const requests = pins.reset ? 0 : rising & (control >>> 3);
  function expect(name, expected) {
    const value = values[index[name]];
    if (value !== expected) assert.equal(value, expected, name + ' at edge ' + edge);
  }
  expect('screen.line', y);
  expect('screen.next_line', Math.floor(nextTick / line));
  expect('lcd.mapped', Number(port === 0 || port === 1));
  expect('lcd.value', port === 0 ? status : port === 1 ? y : 0);
  expect('lcd.status', status);
  expect('lcd.compare', control >>> 8);
  expect('lcd.requests', requests);
  return {nextTick, next};
}

const pulses = [[], [], []];
let previous;
for (let edge = 0; edge < end; ++edge) {
  const pins = changes.get(edge) ?? idle;
  if (pins !== previous)
    for (const [pin, value] of Object.entries(pins)) after[index[pin]] = value;
  previous = pins;
  step();
  const row = reference.get(edge);
  if (row) {
    for (const [i, node] of first.nodes.entries()) {
      if (before[i] !== row.before[i]) assert.fail('native before ' + edge + ' ' + node.name);
      if (after[i] !== row.after[i]) assert.fail('native after ' + edge + ' ' + node.name);
    }
  }
  const {nextTick, next} = check(before, pins, edge);
  for (let bit = 0; bit < 3; ++bit)
    if (before[index['lcd.requests']] & (1 << bit)) pulses[bit].push(edge);
  tick = nextTick;
  control = next;
  check(after, pins, edge);
}
assert.deepEqual(pulses[0], [hidden - 1]);
assert.deepEqual(pulses[1], Array.from({length: 228}, (_, i) => i * line + 1005));
assert.deepEqual(pulses[2], [2, 8, line + 3, hidden - 1, last - 1, frame - 1]);
console.log('Passed DISPSTAT, VCOUNT, all 228 HBlank requests, VBlank, line matches and reset.');
