// HBlank takes the bus from a stalled CPU load. The two masters want
// adjacent IWRAM halfwords, so accepting the previous read is observable.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'samples/thumb/board.fab';
const {nodes} = readTrace(execFileSync(cli,
  ['trace', board, '--rom', 'samples/thumb/program.rom', '--edges', '1']));
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
const module = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step, stepHeld} = new WebAssembly.Instance(module).exports;
const slots = signalSlots(nodes.length);
const after = new Uint32Array(memory.buffer, 0, nodes.length);
const before = new Uint32Array(memory.buffer, slots * 4, nodes.length);
const rom = Buffer.from(memory.buffer, slots * 8, 65536);
const vram = new Uint32Array(memory.buffer, rom.byteOffset + rom.length, 65536);

const work = 0x03000000, screen = 0x06000000;
const code = [
  0xa40f,                 // ADR r4, literal table at 0x40
  0xcc21, 0x6028,         // LDMIA r4!,{r0,r5}; STR r0,[r5]
  0xcc0f, 0xc307,         // LDMIA r4!,{r0-r3}; STMIA r3!,{r0-r2}
  0x882e, 0xe7fe          // LDRH r6,[r5]; B .
];
code.forEach((op, i) => rom.writeUInt16LE(op, i * 2));
// Repeat one halfword every visible HBlank, fixed source, IRQ on completion.
[0xabcd1234, work, work + 2, screen, 0xe3000001, 0x040000d4]
  .forEach((word, i) => rom.writeUInt32LE(word, 0x40 + i * 4));
init();
let next = 0;
function tick(edge, stall = 0) {
  assert(edge >= next);
  while (next < edge) {
    stepHeld();
    next++;
  }
  after[id.stall] = stall;
  step();
  next++;
  assert.equal(after[id['cpu.fault']], 0);
}

tick(0);
tick(21, 1);
assert.equal(before[id['cpu.load']], 1);
assert.equal(before[id.bus_address], work);
tick(1005, 1);
assert.equal(before[id['screen.hstart']], 1);
assert.equal(before[id['cpu.load']], 1);
assert.equal(before[id.ready], 0);
assert.equal(before[id.memory], 0x1234);
assert.equal(before[id.pc], 10);
assert.equal(after[id['dma.busy']], 1);

// Release stall just as DMA presents its address. RAM still contains
// the CPU response for this clock. The DMA read must take one more.
tick(1006);
assert.equal(before[id.bus_address], work + 2);
assert.equal(before[id.memory], 0x1234);
assert.equal(before[id['work.ready']], 0);
assert.equal(before[id['cpu.load']], 0);
tick(1007);
assert.equal(before[id.bus_address], work + 2);
assert.equal(before[id['work.ready']], 1);
assert.equal(before[id.memory], 0xabcd);
tick(1008);
assert.equal(before[id.bus_address], screen);
assert.equal(before[id.write], 1);
assert.equal(before[id.bus_data], 0xabcd);
assert.equal(before[id['irq.pending']], 0);
assert.equal(after[id['irq.pending']], 1 << 11);
assert.equal(after[id.pc], 10);
assert.equal(after[id['cpu.r6']], 0);
assert.equal(vram[0], 0x2bcd);

// The original load presents its own address again, then retires once.
tick(1009);
assert.equal(before[id['cpu.load']], 1);
assert.equal(before[id.bus_address], work);
assert.equal(before[id.ready], 0);
tick(1010);
assert.equal(before[id.ready], 1);
assert.equal(after[id['cpu.r6']], 0x1234);
assert.equal(after[id.pc], 12);

// Line 227 clears VBlank but is still hidden. No extra HBlank DMA
// may advance the destination before the first line of the next frame.
const hblank = line => line * 1232 + 1005;
tick(hblank(227));
assert.equal(before[id['screen.line']], 227);
assert.equal(before[id['screen.hstart']], 1);
assert.equal(before[id['screen.vblank']], 0);
assert.equal(after[id['dma.busy']], 0);
assert(vram.slice(0, 160).every(pixel => pixel === 0x2bcd));
assert.equal(vram[160], 0);
tick(hblank(228) + 3);
assert.equal(before[id.write], 1);
assert.equal(before[id.bus_address], screen + 320);
assert.equal(vram[160], 0x2bcd);
console.log('Passed Thumb HBlank DMA, IWRAM handoff, CPU resume, IF11 and visible-line repeat.');
