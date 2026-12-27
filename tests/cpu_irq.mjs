// Drive the CPU's request line directly, independently of any interrupt controller.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const rom = Buffer.alloc(256);
rom.set([
  0x12, 0, 0x13, 0, 1, 0xa5, 2, 0x35, // RETI, WAIT, LDI, LDX
  8, 0, 1, 0x3c, 0x10, 0, 7, 0,       // STORE, LDI, EI, LOAD
  8, 0, 0x13, 0, 0x11, 0, 0x13, 0,    // STORE, WAIT, DI, WAIT
  0x10, 0, 0x13, 0, 8, 0, 9, 0        // EI, WAIT, STORE, JMP
]);
// The bytes following RETI try to write, start a LOAD or restart RETI.
// Neither restore step should execute any of them.
rom.set([1, 0xd0, 2, 0x36, 0x11, 0, 0x10, 0, 0x13, 0, 8, 0, 0x12, 0, 8, 0, 7, 0], 0x80);
rom.set([0x12, 0, 0x12, 0, 8, 0], 0xa0);

// Specify the expected register changes and bus strobes for each edge.
const initial = {
  pc: 0, a: 0, x: 0, waiting: 0, enabled: 0, handling: 0,
  sleeping: 0, restoring: 0, saved_pc: 0, saved_a: 0, saved_x: 0
};
const sequence = [];
let state = initial;
function edge(pc, changes = {}, {irq = 0, vector = 0x80, reset = 0, write = 0, accept = 0} = {}) {
  const before = {...state, write, accept};
  state = {...state, ...changes, pc};
  sequence.push({pins: {reset, irq, vector}, before, after: state});
}
function start() {
  edge(2); // RETI outside a handler
  edge(4, {}, {irq: 1}); // WAIT while disabled
  edge(6, {a: 0xa5});
  edge(8, {x: 0x35});
  edge(10, {}, {write: 1});
  edge(12, {a: 0x3c});
  edge(14, {enabled: 1});
}
function enter(vector) {
  edge(vector, {
    handling: 1, sleeping: 0, saved_pc: state.pc, saved_a: state.a, saved_x: state.x
  }, {irq: 1, accept: 1, vector});
}
function quickReturn() {
  enter(0xa0);
  edge(0xa2, {restoring: 1});
  edge(0xa4);
  edge(state.saved_pc, {handling: 0, restoring: 0});
}

start();
edge(14, {waiting: 1});
edge(16, {waiting: 0, a: 0xa5}, {irq: 1, vector: 0xa0}); // pending LOAD completes first
enter(0x80); // preempt STORE at the vector selected on this edge
const held = {irq: 1};
edge(0x82, {a: 0xd0}, held);
edge(0x84, {x: 0x36}, held);
edge(0x86, {}, held); // DI, EI and WAIT have no effect in the handler
edge(0x88, {}, held);
edge(0x8a, {}, held);
edge(0x8c, {}, {irq: 1, write: 1});
edge(0x8e, {a: 0xa5, restoring: 1}, held);
edge(0x90, {x: 0x35}, held);
edge(16, {handling: 0, restoring: 0}, held);
quickReturn(); // still asserted, accepted only after the final JMP
edge(18, {}, {write: 1}); // interrupted STORE issues exactly once
edge(20, {sleeping: 1});
edge(20);
edge(20); // sleeping at DI must leave interrupts enabled
quickReturn();
edge(22, {enabled: 0});
edge(24, {}, held);
edge(26, {enabled: 1}, held);
quickReturn(); // the pending IRQ preempts WAIT itself
edge(28, {sleeping: 1});
edge(28); // sleeping at STORE must suppress writes
enter(0xa0);
edge(0xa2, {restoring: 1});
edge(0, initial, {reset: 1, irq: 1}); // cancel before restoring X
start();
enter(0xa0); // the first half of LOAD has not issued
edge(0xa2, {restoring: 1});
edge(0xa4);
edge(0, initial, {reset: 1, irq: 1}); // cancel the final JMP
start();
edge(14, {waiting: 1});
edge(0, initial, {reset: 1, irq: 1});
start();
edge(14, {waiting: 1});
edge(16, {waiting: 0, a: 0xa5});
edge(0, initial, {reset: 1, irq: 1}); // reset beats acceptance and STORE
start();
edge(14, {waiting: 1});
edge(16, {waiting: 0, a: 0xa5}, {irq: 1});
edge(18, {}, {write: 1}); // a request withdrawn before acceptance is lost

const dir = mkdtempSync(join(tmpdir(), 'fabrica-irq-'));
try {
  for (const file of ['cpu8.fab', 'irq.fab'])
    copyFileSync(new URL('../library/processors/' + file, import.meta.url), join(dir, file));
  const board = join(dir, 'board.fab');
  const media = join(dir, 'cpu.rom');
  writeFileSync(media, rom);
  writeFileSync(board, [
    'use irq.fab as processors',
    'reset 1 input', 'irq 1 input', 'vector 8 input', 'low 1 const 0',
    'instance cpu processors.Cpu8Irq reset low opcode operand rom_data ram irq vector',
    'opcode 8 rom cpu.pc', 'operand 8 rom cpu.operand_address', 'rom_data 8 rom cpu.rom_address',
    'ram 8 ram cpu.x cpu.x cpu.a cpu.write'
  ].join('\n'));
  const args = ['trace', board, '--rom', media, '--edges', String(sequence.length)];
  sequence.forEach(({pins}, i) => {
    for (const [name, value] of Object.entries(pins))
      if (value !== sequence[i - 1]?.pins[name]) args.push('--set', String(i), name, String(value));
  });
  const {nodes, edges} = readTrace(execFileSync(cli, args));
  const index = Object.fromEntries(nodes.map((n, i) => [n.name, i]));
  const wasm = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
  const {memory, init, step} = new WebAssembly.Instance(wasm).exports;
  const slots = signalSlots(nodes.length);
  const after = new Uint32Array(memory.buffer, 0, slots);
  const before = new Uint32Array(memory.buffer, slots * 4, slots);
  new Uint8Array(memory.buffer, slots * 8, rom.length).set(rom);
  init();

  function check(values, expected, phase) {
    for (const [name, value] of Object.entries(expected))
      assert.equal(values[index['cpu.' + name]], value, phase + ' ' + name);
  }
  assert.equal(edges.length, sequence.length);
  const ram = Buffer.alloc(256);
  for (const row of edges) {
    const i = row.edge;
    const spec = sequence[i];
    for (const [name, value] of Object.entries(spec.pins)) after[index[name]] = value;
    step();
    check(row.before, spec.before, 'native before ' + i);
    check(row.after, spec.after, 'native after ' + i);
    check(before, spec.before, 'Wasm before ' + i);
    check(after, spec.after, 'Wasm after ' + i);
    const {x, a, write} = spec.before;
    assert.equal(row.after[index.ram], ram[x]);
    assert.equal(after[index.ram], ram[x]);
    if (write) ram[x] = a;
  }
  console.log('Passed CPU interrupt entry, LOAD and STORE timing, sleep, non-nesting, return and reset.');
} finally {
  rmSync(dir, {recursive: true, force: true});
}
