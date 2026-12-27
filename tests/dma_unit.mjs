// Compare a byte-copy model against both phases of the native and Wasm buses.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'tests/dma_unit.fab';
const idle = {reset: 0, start: 0, source: 0, destination: 0, count: 0, ready: 1, rival: 0, target: 0, value: 0};
const start = (source, destination, count) => ({...idle, start: 1, source, destination, count});
const rival = (target, value) => ({...idle, rival: 1, target, value});
const stall = {...idle, ready: 0};
const reset = {...idle, reset: 1, rival: 1, start: 1, count: 1};

const cycles = [
  rival(255, 0xa5), rival(0, 0x5a), rival(1, 0x3c), rival(42, 0xd1),
  // Wrap both addresses. Steal a read, then steal the first write and
  // overwrite its source while unrelated RAM responses are on the bus.
  start(0xffff, 0xfffe, 3), rival(42, 0x11), {...stall, rival: 1}, idle,
  rival(42, 0x22), rival(255, 0x13), stall, idle,
  idle, idle, idle, start(40, 41, 1), // start on the last write is ignored
  idle, start(0, 0, 0), idle,
  // Forward overlap propagates the original first byte.
  start(254, 255, 3), idle, idle, idle, idle, idle, idle,
  // Reset during a read request and during both kinds of pending write.
  start(1, 2, 1), reset, idle,
  start(1, 2, 1), idle, reset, idle,
  start(1, 2, 1), idle, stall, reset, idle,
  start(1, 3, 1), idle, idle, idle
];

const args = ['trace', board, '--edges', String(cycles.length)];
cycles.forEach((pins, edge) => {
  for (const [name, value] of Object.entries(pins))
    if (value !== cycles[edge - 1]?.[name]) args.push('--set', String(edge), name, String(value));
});
const {nodes, edges} = readTrace(execFileSync(cli, args));
const index = Object.fromEntries(nodes.map((n, i) => [n.name, i]));
const wasm = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step} = new WebAssembly.Instance(wasm).exports;
const stride = signalSlots(nodes.length);
const after = new Uint32Array(memory.buffer, 0, stride);
const before = new Uint32Array(memory.buffer, stride * 4, stride);
const ram = new Uint32Array(memory.buffer, stride > 256 ? stride * 8 + 65536 : 2304, 256);
init();

// The copy holds one byte from each accepted read until its write succeeds.
const bytes = new Uint32Array(256);
let job = null, done = 0, response = 0;
function observe(pins) {
  const request = Boolean(job && !pins.reset);
  const ready = pins.ready && !pins.reset;
  const write = request && job.byte !== null;
  const grant = ready && request && !pins.rival;
  return {
    'arb.grant0': Number(ready && pins.rival), 'arb.grant1': Number(grant),
    'dma.request': Number(request), 'dma.write': Number(write),
    'dma.address': request ? (write ? job.destination : job.source) : undefined,
    'dma.data': write ? job.byte : undefined,
    commit: Number(grant && write), busy: Number(Boolean(job)),
    remaining: job?.count ?? 0, done, ram: response
  };
}

function clock(pins, bus) {
  const address = bus['arb.grant1'] ? bus['dma.address'] & 255 : pins.target;
  response = bytes[address];
  if (bus['arb.grant0']) bytes[address] = pins.value;
  done = 0;
  if (pins.reset) job = null;
  else if (!job && pins.start) {
    if (pins.count) job = {...pins, byte: null};
    else done = 1;
  } else if (bus['arb.grant1']) {
    if (job.byte === null) job.byte = response;
    else {
      bytes[address] = job.byte;
      job.byte = null;
      job.source = (job.source + 1) & 65535;
      job.destination = (job.destination + 1) & 65535;
      if (--job.count === 0) {
        job = null;
        done = 1;
      }
    }
  }
}

function compare(trace, values, bus, phase) {
  for (const [name, value] of Object.entries(bus)) {
    if (value === undefined) continue;
    assert.equal(trace[index[name]], value, 'native ' + phase + ' ' + name);
    assert.equal(values[index[name]], value, 'Wasm ' + phase + ' ' + name);
  }
}

assert.equal(edges.length, cycles.length);
for (const row of edges) {
  const pins = cycles[row.edge];
  for (const [name, value] of Object.entries(pins)) after[index[name]] = value;
  step();
  const bus = observe(pins);
  compare(row.before, before, bus, 'before ' + row.edge);
  clock(pins, bus);
  compare(row.after, after, observe(pins), 'after ' + row.edge);
  assert.deepEqual(ram, bytes);
}
assert.deepEqual([...ram.slice(0, 4)], [0xa5, 0xa5, 0, 0xa5]);

// Full-length in-place transfer. No bubbles between granted bus cycles.
for (const [name, value] of Object.entries(start(0x1234, 0x1234, 65535))) after[index[name]] = value;
step();
after[index.start] = 0;
for (let i = 0; i < 65535; ++i) {
  for (let write = 0; write < 2; ++write) {
    step();
    assert.equal(before[index['dma.address']], (0x1234 + i) & 65535);
    assert.equal(before[index['arb.grant1']], 1);
    assert.equal(before[index['dma.write']], write);
    assert.equal(before[index.remaining], 65535 - i);
    assert.equal(before[index.done], 0);
  }
}
assert.equal(after[index.done], 1);
assert.equal(after[index.busy], 0);
assert.equal(after[index.remaining], 0);
assert.deepEqual(ram, bytes);
console.log('Passed DMA timing, arbitration, stalled writes, reset, wrap, overlap and full-length copy.');
