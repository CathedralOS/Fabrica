// Exercise the memory-mapped channel independently of the CPU and arbiter.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'tests/gba_dma3.fab';
const base = 0x040000d4, mask = 0x0fffffff;
const bus = (read = 0, grant = 1) => ({reset: 0, address: base + 10, byte: 0, data: 0, write: 0, grant, read});
const store = (offset, data, byte = 0) => ({...bus(0, 0), address: base + offset, byte, data, write: 1});
const program = (src, dst, count, control) => [
  store(0, src & 65535), store(2, src >>> 16), store(4, dst & 65535), store(6, dst >>> 16),
  store(8, count), store(10, control)
];

function model() {
  // The programmed bytes survive completion. Running addresses and count
  // belong to this transfer only. A unit queues all reads before any writes.
  const ports = Buffer.alloc(12), payload = [];
  let source = 0, destination = 0, remaining = 0, phase = 0;
  function observe({reset, address, grant}) {
    const offset = address - base;
    const control = ports.readUInt16LE(10);
    const halves = control & 0x400 ? 2 : 1;
    const storing = !reset && phase >= halves;
    const complete = storing && grant && remaining === 1 && phase === 2 * halves - 1;
    return {
      mapped: Number(offset >= 0 && offset < 12), value: offset === 10 || offset === 11 ? control : 0,
      control, busy: Number(remaining !== 0), remaining, storing: Number(storing),
      source: source + (halves === 2 && phase === 1 ? 2 : 0),
      destination: destination + (phase === 3 ? 2 : 0),
      payload: storing ? payload[phase - halves] : undefined,
      complete: Number(complete), request: Number(complete && !!(control & 0x4000))
    };
  }
  function clock({reset, address, byte, data, write, grant, read}) {
    if (reset) {
      ports.fill(0);
      source = destination = remaining = phase = 0;
      return;
    }
    if (remaining) {
      if (!grant) return;
      const control = ports.readUInt16LE(10);
      const size = control & 0x400 ? 4 : 2;
      if (phase < size / 2) payload[phase] = read;
      if (++phase === size) {
        phase = 0;
        const delta = [size, -size, 0, size];
        source = (source + delta[(control >> 7) & 3]) & mask;
        destination = (destination + delta[(control >> 5) & 3]) & mask;
        if (--remaining === 0) ports[11] &= 0x7f;
      }
      return;
    }
    const offset = address - base;
    if (!write || offset < 0 || offset >= 12) return;
    if (byte) ports[offset] = data & 255;
    else ports.writeUInt16LE(data, offset & ~1);
    ports[10] &= 0xe0;
    const control = ports.readUInt16LE(10);
    if (!(control & 0x8000)) return;
    if ((control & 0x3800) || (control & 0x180) === 0x180) {
      ports[11] &= 0x7f;
      return;
    }
    const aligned = mask & (control & 0x400 ? ~3 : ~1);
    source = ports.readUInt32LE(0) & aligned;
    destination = ports.readUInt32LE(4) & aligned;
    remaining = ports.readUInt16LE(8) || 65536;
  }
  return {observe, clock};
}

const wasm = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step} = new WebAssembly.Instance(wasm).exports;
function trace(cycles) {
  const args = ['trace', board, '--edges', String(cycles.length)];
  cycles.forEach((pins, edge) => {
    for (const [key, value] of Object.entries(pins))
      if (value !== cycles[edge - 1]?.[key]) args.push('--set', String(edge), key, String(value));
  });
  return readTrace(execFileSync(cli, args));
}
const {nodes} = trace([bus()]);
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
const slots = signalSlots(nodes.length);
const after = new Uint32Array(memory.buffer, 0, slots);
const before = new Uint32Array(memory.buffer, slots * 4, slots);
function run(cycles) {
  const {edges} = trace(cycles);
  const channel = model(), writes = [];
  function check(native, wasm, pins, phase) {
    for (const [key, value] of Object.entries(channel.observe(pins))) {
      if (value === undefined) continue;
      const index = id['dma.' + key];
      assert.equal(native[index], value, 'native ' + phase + ' ' + key);
      assert.equal(wasm[index], value, 'Wasm ' + phase + ' ' + key);
    }
  }
  init();
  assert.equal(edges.length, cycles.length);
  for (const row of edges) {
    const pins = cycles[row.edge];
    for (const [name, value] of Object.entries(pins)) after[id[name]] = value;
    step();
    check(row.before, before, pins, 'before ' + row.edge);
    if (pins.grant && before[id['dma.storing']])
      writes.push([before[id['dma.destination']], before[id['dma.payload']]]);
    channel.clock(pins);
    check(row.after, after, pins, 'after ' + row.edge);
  }
  return writes;
}

// Disabled, non-immediate timing, DRQ and prohibited source mode cannot
// launch. A stalled CPU write never starts a channel either.
run([
  ...[-1, 12, 10 + 0x10000, 10 + 0x80000000].map(offset => store(offset, 0xffff)),
  ...[0x7fff, 0x9000, 0xa000, 0xb000, 0x8800, 0x8180].map(v => store(11, v)),
  {...store(10, 0xc000), write: 0}, bus(), bus(),
  // Program nonzero values into all five write-only ports. The high byte
  // of count merges with the latch even though the readback is zero.
  ...program(0x08012345, 0x06023456, 0x00ff, 0x4000), store(9, 0x55ff, 1),
  ...Array.from({length: 12}, (_, i) => ({...bus(), address: base + i})),
  store(10, 0x8000), bus(0x3210), bus()
]);

// Stall every phase. Denied reads supply poison and the read bus changes
// during writes. The first halfword crosses address zero in both directions.
const stalled = (...values) => values.flatMap(value => [bus(0xdead, 0), bus(value)]);
assert.deepEqual(run([
  ...program(0xffffffff, 0xf0000001, 3, 0xc23f),
  ...stalled(0x1234, 0, 0x5678, 1, 0x9abc, 2), bus(),
  // Relaunch with fixed source and destination. A busy channel ignores
  // attempts to disable it or overwrite the programmed count.
  store(10, 0x8140), store(10, 0), bus(3), store(8, 0), bus(), bus(4), bus(), bus(5), bus(),
  store(10, 0x8000), bus(6), bus()
]), [[0, 0x1234], [mask - 1, 0x5678], [mask - 3, 0x9abc], [0, 3], [0, 4], [0, 5], [0, 6]]);

// Program each lane separately, including the count and enable bytes.
// Decrement the word source through zero and increment the destination.
const bytes = [3, 0, 0, 0xf0, 255, 255, 255, 255, 2, 0, 0xe0, 0xc4];
assert.deepEqual(run([
  ...bytes.map((v, i) => store(i, 0xab00 | v, 1)),
  ...stalled(1, 2, 3, 4, 5, 6, 7, 8), bus()
]), [[mask - 3, 1], [mask - 1, 2], [0, 5], [2, 6]]);

// Reset overrides any granted phase, even the final interrupting write.
const aborts = [];
for (let phase = 0; phase < 4; ++phase) {
  aborts.push(...program(0x801, 0x407, 1, 0xc400), ...Array(phase).fill(bus(0x5aac)),
    {...store(10, 0xc000), grant: 1, reset: 1}, bus());
}
assert.deepEqual(run(aborts), [[0x404, 0x5aac]]);

// Zero count means 65536 units, independently of width. Check every beat
// directly, without materializing a full native trace of the transfer.
for (const halves of [1, 2]) {
  init();
  for (const pins of program(0x08000001, 0x06000001, 0, halves === 2 ? 0xc400 : 0x8000)) {
    for (const [name, value] of Object.entries(pins)) after[id[name]] = value;
    step();
  }
  after[id.write] = 0;
  after[id.grant] = 1;
  for (let unit = 0; unit < 65536; ++unit) {
    for (let phase = 0; phase < halves * 2; ++phase) {
      const writing = phase >= halves;
      const offset = 2 * (unit * halves + phase % halves);
      after[id.read] = writing ? 0 : (offset ^ 0x55aa) & 65535;
      step();
      assert.equal(before[id['dma.remaining']], 65536 - unit);
      assert.equal(before[id['dma.storing']], Number(writing));
      assert.equal(before[id[writing ? 'dma.destination' : 'dma.source']],
        (writing ? 0x06000000 : 0x08000000) + offset);
      if (writing) assert.equal(before[id['dma.payload']], (offset ^ 0x55aa) & 65535);
      const final = unit === 65535 && phase === 2 * halves - 1;
      assert.equal(before[id['dma.complete']], Number(final));
      assert.equal(before[id['dma.request']], Number(final && halves === 2));
    }
  }
  assert.equal(after[id['dma.busy']], 0);
  assert.equal(after[id['dma.remaining']], 0);
}
console.log('Passed DMA3 registers, denied phases, address modes, reset, completion and both 65,536-unit widths.');
