// Check every pending state and combination of control pins in both
// the native trace and generated Wasm. The model uses a two-bit bitset.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
function outputs(pending, pins) {
  const mask = pins.enable0 | (pins.enable1 << 1);
  const ready = pins.reset ? 0 : pending & mask;
  const source = ready & 1 ? 0 : 1;
  return {
    irq: Number(ready !== 0), vector: ready ? pins['vector' + source] : 0,
    pending0: pending & 1, pending1: pending >> 1,
    ack0: Number(pins.accept && (ready & 1)), ack1: Number(pins.accept && ready === 2)
  };
}

function run(board, wasm, cycles) {
  // Each group fits within the CLI's 256-drive limit.
  const args = ['trace', board, '--edges', String(cycles.length)];
  cycles.forEach((pins, i) => {
    for (const [name, value] of Object.entries(pins)) {
      if (value !== cycles[i - 1]?.[name]) args.push('--set', String(i), name, String(value));
    }
  });
  const {nodes, edges} = readTrace(execFileSync(cli, args));
  const index = Object.fromEntries(nodes.map((n, i) => [n.name, i]));
  const values = new Uint32Array(wasm.memory.buffer);
  const stride = signalSlots(nodes.length);
  function check(samples, expected, phase, base) {
    for (const [name, value] of Object.entries(expected)) {
      assert.equal(samples[index[name]], value, 'trace ' + phase + ' ' + name);
      assert.equal(values[base + index[name]], value, 'Wasm ' + phase + ' ' + name);
    }
  }
  wasm.init();
  let pending = 0;
  assert.equal(edges.length, cycles.length);
  for (const {edge, before, after} of edges) {
    const pins = cycles[edge];
    for (const [name, value] of Object.entries(pins)) values[index[name]] = value;
    wasm.step();
    const old = outputs(pending, pins);
    check(before, old, 'before ' + edge, stride);
    const cleared = old.ack0 | (old.ack1 << 1);
    const requests = pins.request0 | (pins.request1 << 1);
    pending = pins.reset ? 0 : (pending & ~cleared) | requests;
    check(after, outputs(pending, pins), 'after ' + edge, 0);
  }
}

const dir = mkdtempSync(join(tmpdir(), 'fabrica-interrupts-'));
try {
  copyFileSync(new URL('../library/bus/interrupts.fab', import.meta.url), join(dir, 'interrupts.fab'));
  const board = join(dir, 'board.fab');
  writeFileSync(board, [
    'use interrupts.fab as bus',
    'reset 1 input', 'request0 1 input', 'request1 1 input',
    'enable0 1 input', 'enable1 1 input', 'vector0 8 input', 'vector1 8 input', 'accept 1 input',
    'instance ctl bus.Interrupts2 reset request0 request1 enable0 enable1 vector0 vector1 accept',
    'irq 1 buf ctl.irq', 'vector 8 buf ctl.vector',
    'pending0 1 buf ctl.pending0', 'pending1 1 buf ctl.pending1',
    'ack0 1 buf ctl.ack0', 'ack1 1 buf ctl.ack1',
    // Verification rejects a combinational cycle if either output depends on accept.
    'instance cpu bus.Interrupts2 reset request0 request1 enable0 enable1 vector0 vector1 take',
    'zero 8 const 0', 'nonzero 1 lt zero cpu.vector', 'take 1 and cpu.irq nonzero'
  ].join('\n'));
  const module = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
  const wasm = new WebAssembly.Instance(module).exports;
  const idle = {reset: 0, request0: 0, request1: 0, enable0: 0, enable1: 0, vector0: 0, vector1: 0, accept: 0};
  for (let state = 0; state < 4; ++state) {
    for (let group = 0; group < 64; group += 8) {
      const cycles = [];
      for (let bits = group; bits < group + 8; ++bits) {
        // Seed the desired state while both sources are masked. Include
        // vector zero, which is valid even when an interrupt is active.
        const vector0 = ((bits - 40) * 33) & 255;
        cycles.push({...idle, reset: 1}, {...idle, request0: state & 1, request1: state >> 1}, {
          reset: bits & 1, request0: (bits >> 1) & 1, request1: (bits >> 2) & 1,
          enable0: (bits >> 3) & 1, enable1: (bits >> 4) & 1, accept: bits >> 5,
          vector0, vector1: vector0 ^ 255
        });
      }
      run(board, wasm, cycles);
    }
  }
  // Keep accept high. A new source 0 request holds priority for one more
  // edge, then source 1 becomes visible with its current vector.
  const taking = {...idle, enable0: 1, enable1: 1, accept: 1, vector0: 240, vector1: 97};
  run(board, wasm, [
    {...taking, request0: 1, request1: 1}, {...taking, request0: 1},
    taking, {...taking, vector1: 255}, taking
  ]);
  console.log('Passed all interrupt states, control combinations and priority handoffs in native traces and Wasm.');
} finally {
  rmSync(dir, {recursive: true, force: true});
}
