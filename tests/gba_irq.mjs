// Compare both phases of every edge against a bitset model.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'tests/gba_irq.fab';
const ie = 0x04000200, flags = 0x04000202, ime = 0x04000208, all = 0x3fff;
const read = (address, pins) => ({reset: 0, address, byte: 0, data: 0, write: 0, requests: 0, ...pins});
const write = (address, data, pins) => read(address, {write: 1, data, ...pins});

function model() {
  let enabled = 0, pending = 0, master = 0;
  function observe({address}) {
    const port = address - address % 2;
    const value = port === ie ? enabled : port === flags ? pending : port === ime ? master : undefined;
    return {mapped: Number(value !== undefined), value: value ?? 0, enabled, pending, master,
      line: Number(master && (enabled & pending) !== 0)};
  }
  function clock({reset, address, byte, data, write, requests}) {
    if (reset) {
      enabled = pending = master = 0;
      return;
    }
    if (write) {
      const shift = byte && address % 2 ? 8 : 0;
      const mask = byte ? 0xff << shift : 0xffff;
      const bits = (data << shift) & mask;
      switch (address - address % 2) {
        case ie: enabled = ((enabled & ~mask) | bits) & all; break;
        case flags: pending &= ~bits; break;
        case ime: if (mask & 1) master = bits & 1; break;
      }
    }
    // Requests latch even while masked and win over a same-edge clear.
    pending |= requests;
  }
  return {observe, clock};
}

const module = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step} = new WebAssembly.Instance(module).exports;
function run(cycles) {
  const args = ['trace', board, '--edges', String(cycles.length)];
  cycles.forEach((pins, edge) => {
    for (const [name, level] of Object.entries(pins)) {
      if (level !== cycles[edge - 1]?.[name]) args.push('--set', String(edge), name, String(level));
    }
  });
  const {nodes, edges} = readTrace(execFileSync(cli, args));
  const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
  const after = new Uint32Array(memory.buffer, 0, nodes.length);
  const before = new Uint32Array(memory.buffer, signalSlots(nodes.length) * 4, nodes.length);
  const registers = model();
  function check(phase, native, wasm, pins) {
    for (const [name, expected] of Object.entries(registers.observe(pins))) {
      assert.equal(native[id[name]], expected, 'native ' + phase + ' ' + name);
      assert.equal(wasm[id[name]], expected, 'Wasm ' + phase + ' ' + name);
    }
  }
  init();
  assert.equal(edges.length, cycles.length);
  for (const row of edges) {
    const pins = cycles[row.edge];
    for (const [name, value] of Object.entries(pins)) after[id[name]] = value;
    step();
    check('before ' + row.edge, row.before, before, pins);
    registers.clock(pins);
    check('after ' + row.edge, row.after, after, pins);
  }
}

run([
  // Raise requests with both gates closed, then change each gate alone.
  read(flags, {requests: 0x2041}), write(ie, 0x2000), write(ime, 0xfffe),
  write(ime + 1, 1, {byte: 1}), write(ime, 1, {byte: 1}), write(ime + 1, 0, {byte: 1}),
  read(ime + 1), write(ie, 0x10), read(flags + 1, {requests: 0x10}), write(ime, 0), write(ime, 0xffff),

  // The low data byte selects the new lane. Poison the other byte to
  // catch accidental halfword writes and clears of the opposite lane.
  write(ie, 0xffff), write(ie, 0xe05a, {byte: 1}), write(ie + 1, 0x81a5, {byte: 1}),
  read(ie + 1, {byte: 1}), read(flags, {requests: all}),
  write(flags + 1, 0xff31, {byte: 1}), write(flags, 0xff83, {byte: 1}),
  write(flags, 0xc000), write(flags, 0), write(flags, 0xffff, {requests: 0x2108}),

  // A held address and data do not commit a store. Requests still latch.
  read(ie, {data: 0}), read(ime, {data: 0}), read(flags, {data: 0xffff, requests: 1}),
  read(flags + 1, {byte: 1, data: 0xffff}), read(flags + 1, {byte: 1, data: 0xffff}),
  write(flags + 1, 0xffff, {byte: 1}),
  ...[ie - 1, flags + 2, ime - 1, ime + 2, ie + 0x10000, flags + 0x80000000]
    .map(address => write(address, 0xffff)),
  write(ime + 0x1000000, 0),

  // Halfword stores are aligned even when the raw low address bit is set.
  write(ie + 1, 0x3001), write(ime + 1, 0), write(flags + 1, 0x0008),

  // Synchronous reset overrides both a committing store and new requests.
  write(ie, all), write(ime, 1), write(ie, all, {reset: 1, requests: all}),
  read(ie), read(flags), read(ime)
]);

// Enable each source in isolation. Pending neighbors must neither raise
// the line nor be lost when the matching flag is acknowledged by byte.
const sources = [write(ime, 1)];
for (let i = 0; i < 14; i++) {
  const bit = 1 << i, address = flags + (i >> 3), clear = 1 << (i % 8);
  sources.push(write(ie, bit, {requests: all ^ bit}), read(flags, {requests: bit}),
    write(address, clear, {byte: 1, requests: bit}), write(address, clear, {byte: 1}),
    write(flags, all));
}
run(sources);
console.log('Passed GBA interrupt masks, byte lanes, concurrent requests and resets in native traces and Wasm.');
