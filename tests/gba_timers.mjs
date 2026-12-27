// Compare the four timers with a model that schedules ticks by absolute edge.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'tests/gba_timers.fab';
const base = 0x04000100;
const periods = [1, 64, 256, 1024];
const cycle = (offset, data, byte = 0) => ({
  reset: 0, address: base + offset, byte, data: data ?? 0, write: Number(data !== undefined)
});
const reset = {...cycle(2, 0xff), reset: 1};
const empty = () => ({count: 0, control: 0, reload: 0, start: 0});

function model() {
  const timers = Array.from({length: 4}, empty);
  function observe(edge, {address, reset}) {
    const port = timers[Math.floor((address - base) / 4)];
    const value = port ? (address & 2 ? port.control : port.count) : 0;
    const tick = [];
    let overflow = 0, requests = 0;
    for (const [i, {count, control, start}] of timers.entries()) {
      const due = control & 4 ? overflow & (1 << (i - 1)) : (edge - start) % periods[control & 3] === 0;
      tick.push(Boolean(!reset && (control & 128) && due));
      if (tick[i] && count === 65535) {
        overflow |= 1 << i;
        if (control & 64) requests |= 1 << i;
      }
    }
    return {mapped: Number(!!port), value, overflow, requests, tick};
  }

  function step(edge, {address, data, byte, write, reset}, tick) {
    for (const [i, t] of timers.entries()) {
      if (reset) {
        Object.assign(t, empty());
        continue;
      }
      const {reload, control} = t;
      if (write && Math.floor((address - base) / 4) === i) {
        const key = address & 2 ? 'control' : 'reload';
        const shift = byte && (address & 1) ? 8 : 0;
        const mask = byte ? 255 << shift : 65535;
        t[key] = (t[key] & ~mask) | ((data << shift) & mask);
        t.control &= i ? 0xc7 : 0xc3;
      }
      if ((t.control ^ control) & 0x87) t.start = edge;
      if (!(control & 128) && (t.control & 128)) t.count = reload;
      else if (tick[i]) t.count = t.count === 65535 ? reload : t.count + 1;
    }
  }
  return {timers, observe, step};
}

const wasm = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step} = new WebAssembly.Instance(wasm).exports;
function run(cycles) {
  const args = ['trace', board, '--edges', String(cycles.length)];
  cycles.forEach((pins, edge) => {
    for (const [name, value] of Object.entries(pins))
      if (value !== cycles[edge - 1]?.[name]) args.push('--set', String(edge), name, String(value));
  });
  const {nodes, edges} = readTrace(execFileSync(cli, args, {maxBuffer: 16 * 1024 * 1024}));
  const index = Object.fromEntries(nodes.map((node, i) => [node.name, i]));
  const slots = signalSlots(nodes.length);
  const after = new Uint32Array(memory.buffer, 0, slots);
  const before = new Uint32Array(memory.buffer, slots * 4, slots);
  const reference = model();
  function check(trace, values, result, phase) {
    function expect(name, expected) {
      const i = index['timers.' + name];
      assert.equal(trace[i], expected, 'native ' + phase + ' ' + name);
      assert.equal(values[i], expected, 'Wasm ' + phase + ' ' + name);
    }
    for (const name of ['mapped', 'value', 'overflow', 'requests']) expect(name, result[name]);
    for (const [i, timer] of reference.timers.entries())
      for (const name of ['count', 'reload', 'control']) expect('t' + i + '.' + name, timer[name]);
  }
  init();
  assert.equal(edges.length, cycles.length);
  for (const row of edges) {
    const pins = cycles[row.edge];
    for (const [pin, value] of Object.entries(pins)) after[index[pin]] = value;
    step();
    const old = reference.observe(row.edge, pins);
    check(row.before, before, old, 'before ' + row.edge);
    reference.step(row.edge, pins, old.tick);
    check(row.after, after, reference.observe(row.edge + 1, pins), 'after ' + row.edge);
  }
  return edges.map(({before}) => before[index['timers.overflow']]);
}

// Decode the entire address, including the odd byte of each aligned port.
const ports = [-1, 16, 0x10000, -0x4000000, 0xffffffff - base].map(a => cycle(a, 0xffff));
for (let a = 0; a < 16; a += 4) {
  ports.push(cycle(a + 1, 0x1234), cycle(a, 0xabfe, 1), cycle(a + 1, 0xcd90 + a, 1),
    {...cycle(a, 0xffff), write: 0}, cycle(a + 2, 0xff7f), cycle(a + 3, 0xffff, 1),
    cycle(a + 2, 0xff80, 1), cycle(a + 3, 0, 1));
}
for (let a = -1; a <= 16; ++a) ports.push(cycle(a));
run([...ports, reset, cycle(0)]);

// Merge bytes into the reload latch while count runs ahead of it. The
// divider ticks on the disable edge. Restart from the newly written latch.
run([cycle(0, 0x12ff), cycle(2, 0x80), cycle(0), cycle(1, 0xab34, 1),
  cycle(0, 0xcd56, 1), cycle(0), cycle(2, 0), cycle(0), cycle(2, 0x80), cycle(0)]);

// Align the first ticks of all four divisors. Clear only timer 1's IRQ
// halfway through its period, then disable it exactly on the overflow.
const clocks = [0, 4, 8, 12].map(a => cycle(a, 0xffff));
const boundary = clocks.length + 1024;
function at(edge, pins) {
  while (clocks.length < edge) clocks.push(cycle(4));
  clocks.push(pins);
}
for (let i = 3; i >= 1; --i) at(boundary - periods[i], cycle(4 * i + 2, 0xc0 + i));
at(boundary - 32, cycle(6, 0x81));
at(boundary - 1, cycle(2, 0xc4)); // timer 0 ignores cascade
at(boundary, cycle(6, 0));
// Re-enable with a new reload. A divider change restarts the full period.
clocks.push(cycle(4, 0x1234), cycle(6, 0x82));
at(boundary + 42, cycle(6, 0x81));
at(boundary + 106, cycle(6, 0)); // the old clock still increments count
clocks.push(cycle(4), cycle(6, 0x80), cycle(4), reset);
const pulses = run(clocks);
assert.ok(pulses.slice(0, boundary).every(v => v === 0));
assert.equal(pulses[boundary], 15);

// Cascade in a single edge. On overflow a simultaneous reload write is
// visible only at the next overflow. A denied write still clocks the timers.
const chain = reload => [
  ...[0, 4, 8, 12].map(a => cycle(a, reload)),
  cycle(14, 0x84), cycle(10, 0xc7), cycle(6, 0x84), cycle(2, 0xc0)
];
const cascade = run([...chain(0xffff), {...cycle(6, 0), write: 0}, cycle(0, 0xfffc),
  cycle(0), cycle(0), cycle(0), cycle(0), cycle(6, 0), reset]);
assert.deepEqual(cascade.slice(8), [15, 15, 15, 0, 0, 0, 15, 0]);
const divided = run([...chain(0xfffe), ...Array(32).fill(cycle(12)), reset]);
assert.deepEqual(divided.flatMap((v, i) => v === 15 ? [i] : []), [23, 39]);
// Switch timer 1 to /64 on a cascade tick and back before the next
// divided tick. Reset takes priority over a pending four-way overflow.
const switched = run([...chain(0xffff), cycle(6, 0xc1), cycle(6), cycle(6, 0xc4), cycle(6), reset]);
assert.deepEqual(switched.slice(8), [15, 1, 1, 15, 0]);
console.log('Passed GBA timer mapping, byte writes, prescalers, cascade, overflow IRQs and reset.');
