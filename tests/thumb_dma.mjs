// Program DMA3 through Thumb stores. Copy the last two words of the
// cartridge to the end of IWRAM, then to the final four Mode 3 pixels.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'samples/thumb/board.fab';
// Use the stock cartridge only to obtain the board's signal indices.
const {nodes} = readTrace(execFileSync(cli,
  ['trace', board, '--rom', 'samples/thumb/program.rom', '--edges', '1']));
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
const module = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step} = new WebAssembly.Instance(module).exports;
const slots = signalSlots(nodes.length);
const after = new Uint32Array(memory.buffer, 0, nodes.length);
const before = new Uint32Array(memory.buffer, slots * 4, nodes.length);
const rom = Buffer.from(memory.buffer, slots * 8, 65536);
const vram = new Uint32Array(memory.buffer, rom.byteOffset + rom.length, 65536);
const work = new Uint32Array(memory.buffer, vram.byteOffset + vram.byteLength, 16384);

const source = 0x0800fff8, scratch = 0x03007ff8, screen = 0x06012bf8, dma3 = 0x040000d4;
const data = [0x9421, 0x32ab, 0x4345, 0xfda9];
const code = [
  0xa40f,                         // ADR r4, literal table at 0x40
  0xcc0f, 0xc307, 0x3501,        // LDMIA r4!,{r0-r3}; STMIA r3!,{r0-r2}; ADDS r5,#1
  0xcc0f, 0xc307, 0x3501,        // Program the second copy the same way.
  0xe7fe                         // B .
];
code.forEach((word, i) => rom.writeUInt16LE(word, i * 2));
// The final halfword selects word size and starts DMA. Only the second copy requests IRQ.
[source, scratch, 0x84000002, dma3, scratch, screen, 0xc4000002, dma3]
  .forEach((word, i) => rom.writeUInt32LE(word, 0x40 + i * 4));
data.forEach((value, i) => rom.writeUInt16LE(value, 0xfff8 + i * 2));

function tick(stall = 0, reset = 0) {
  after[id.stall] = stall;
  after[id.reset] = reset;
  step();
  assert.equal(after[id['cpu.fault']], 0);
  if (before[id['dma.busy']] && !reset) {
    for (const name of ['cpu.load', 'cpu.store', 'cpu.retire']) assert.equal(before[id[name]], 0, name);
    assert.equal(after[id.pc], before[id.pc]);
    assert.equal(after[id['cpu.r5']], before[id['cpu.r5']]);
  }
}

function copy(from, to, cancel = false) {
  const display = to === screen;
  for (let i = 0; i < 20 && !after[id['dma.busy']]; i++) tick();
  assert.equal(after[id['dma.busy']], 1);
  assert.equal(after[id.pc], display ? 12 : 6); // CPU points at ADDS while DMA owns the bus.
  assert.equal(after[id['cpu.r5']], +display);
  for (const base of [0, 2]) {
    // Fetch both halves before storing either. Each synchronous source
    // read spends one extra clock presenting its address to IWRAM.
    for (const i of [base, base + 1]) {
      if (from === scratch) {
        tick();
        assert.equal(before[id.bus_address], from + 2 * i);
        assert.equal(before[id['work.ready']], 0);
      }
      tick();
      assert.equal(before[id.bus_address], from + 2 * i);
      assert.equal(before[id.bus_store], 0);
      assert.equal(before[id['work.ready']], 1);
      assert.equal(before[id.memory], data[i]);
    }
    for (const i of [base, base + 1]) {
      // Deny every upper half twice, including the final IRQ-producing beat.
      const stalls = i === base ? 0 : 2;
      for (let wait = stalls; wait >= 0; wait--) {
        const reset = cancel && i === 3 && !wait;
        tick(+(wait > 0), +reset);
        const accepted = !wait && !reset;
        const irq = accepted && display && i === 3;
        assert.equal(before[id['dma.remaining']], 2 - base / 2);
        assert.equal(before[id['work.write']], +(accepted && !display));
        assert.equal(before[id.write], +(accepted && display));
        if (!accepted) assert.equal(display ? vram[38396 + i] : work[16380 + i], 0);
        assert.equal(before[id['dma.request']], +irq);
        assert.equal(after[id['irq.pending']], irq ? 1 << 11 : 0);
        if (reset) return;
        assert.equal(before[id.bus_address], to + 2 * i);
        assert.equal(before[id.bus_data], data[i]);
        assert.equal(before[id.bus_store], 1);
      }
    }
  }
  assert.equal(after[id['dma.busy']], 0);
  assert.equal(after[id['dma.remaining']], 0);
}

for (const cancel of [false, true]) {
  init();
  copy(source, scratch);
  assert.deepEqual([...work.slice(-4)], data);
  copy(scratch, screen, cancel);
  const pixels = data.map(value => value & 0x7fff);
  if (cancel) pixels[3] = 0;
  assert.deepEqual([...vram.slice(38396, 38400)], pixels);
  assert.equal(after[id['dma.busy']], 0);
  assert.equal(after[id.pc], cancel ? 0 : 12);
  tick();
  assert.equal(after[id['cpu.r5']], cancel ? 0 : 2);
  assert.equal(after[id['irq.pending']], cancel ? 0 : 1 << 11);
}
console.log('Passed Thumb DMA3 word copies, synchronous reads, denied writes, CPU hold, IF11 and reset.');
