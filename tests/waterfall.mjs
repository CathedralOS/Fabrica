// Compare the sampled LCD picture and each DMA beat with the cartridge.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'samples/thumb/board.fab', path = 'samples/thumb/waterfall.rom';
const rom = readFileSync(path);
assert.equal(rom.length, 65536);
const {nodes} = readTrace(execFileSync(cli, ['trace', board, '--rom', path, '--edges', '1']));
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
const stride = signalSlots(nodes.length);
const module = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step, stepHeld} = new WebAssembly.Instance(module).exports;
const after = new Uint32Array(memory.buffer, 0, nodes.length);
const before = new Uint32Array(memory.buffer, stride * 4, nodes.length);
const video = new Uint32Array(memory.buffer, stride * 8 + rom.length, 240 * 160);
new Uint8Array(memory.buffer, stride * 8, rom.length).set(rom);

// Decode the static run lengths independently of the Thumb program.
const backdrop = new Uint32Array(video.length);
let used = 0;
for (let pos = 512; ; pos += 4) {
  assert.ok(pos < 0x2e00);
  const count = rom.readUInt16LE(pos), color = rom.readUInt16LE(pos + 2);
  if (!count) break;
  assert.ok(color < 0x8000 && used + count <= backdrop.length);
  backdrop.fill(color, used, used + count);
  used += count;
}
assert.equal(used, backdrop.length);

const line = 1232, frame = 228 * line, blank = 160 * line;
const phases = [0, 28, 28, 27];
const drives = new Map([
  [339806, {stall: 1}], [339809, {stall: 0}], // first scanline read
  [410000, {action: 1}],                     // advance four rows
  [478018, {stall: 1}], [478024, {stall: 0}], // first word store
  [500000, {button_b: 1}],                   // pause with A still down
  [800000, {action: 0, button_b: 0}]         // resume at one row per frame
]);
const transfers = new Map();
const pictures = phases.map((phase, pass) => {
  const spray = phase & 4 ? 0x3d00 : 0x2e00, water = 0x4c00 + phase * 480;
  const picture = backdrop.slice();
  for (let i = 0; i < 64 * 240; ++i) picture[48 * 240 + i] = rom.readUInt16LE(water + 2 * i);
  for (let i = 0; i < 8 * 240; ++i) picture[112 * 240 + i] = rom.readUInt16LE(spray + 2 * i);
  // Spray arrives in the preceding VBlank. Each water row is launched
  // one line before the scanner reaches it, starting at line 47.
  transfers.set(pass * frame + blank - 1, {src: spray, dst: 112 * 240, count: 960, halves: 2});
  for (let row = 0; row < 64; ++row)
    transfers.set((pass + 1) * frame + (47 + row) * line + 1005,
      {src: water + row * 480, dst: (48 + row) * 240, count: 240, halves: 1});
  return picture;
});

init();
let job = null, unit = 0, phase = 0, waits = 0, rows = 0, words = 0, acknowledgements = 0, samples = 0;
// Stop after the fourth visible scan, just before the next VBlank trigger.
for (let edge = 0; edge < phases.length * frame + blank - 1; ++edge) {
  if (drives.has(edge)) {
    for (const [name, value] of Object.entries(drives.get(edge))) after[id[name]] = value;
    step();
  } else stepHeld();
  const pass = Math.floor(edge / frame), tick = edge % frame;
  assert.equal(after[id['cpu.fault']], 0);
  assert.equal(before[id.sample], Number(pass > 0 && tick < blank && tick % line < 960 && tick % 4 === 3));
  if (before[id.sample]) {
    assert.ok(pass > 0);
    const position = before[id['screen.line']] * 240 + before[id['screen.dot']];
    assert.equal(position, samples++);
    assert.equal(before[id['screen.color']], pictures[pass - 1][position]);
  }
  if (tick === blank - 2) {
    assert.equal(samples, pass ? 38400 : 0);
    assert.deepEqual(video, pass ? pictures[pass - 1] : backdrop);
    samples = 0;
  }

  const launch = transfers.get(edge);
  assert.equal(before[id['dma.launch']], Number(!!launch));
  assert.equal(before[id['dma.busy']], Number(!!job));
  let complete = false, interrupt = false;
  if (job) {
    const {src, dst, count, halves} = job;
    const writing = phase >= halves, i = unit * halves + phase % halves;
    const address = writing ? 0x06000000 + 2 * (dst + i) : 0x08000000 + src + 2 * i;
    assert.equal(before[id.bus_address], address);
    assert.equal(before[id['dma.storing']], Number(writing));
    assert.equal(before[id['dma.remaining']], count - unit);
    assert.equal(before[id['cpu.retire']], 0);
    assert.equal(after[id.pc], before[id.pc]);
    assert.equal(before[id['work.ready']], 1 - before[id.stall]);
    assert.equal(before[id.write], Number(writing && !before[id.stall]));
    if (writing) assert.equal(before[id.color], rom.readUInt16LE(src + 2 * i));
    if (before[id.stall]) {
      waits++;
    } else if (++phase === 2 * halves) {
      phase = 0;
      if (halves === 2) words++;
      if (++unit === count) {
        complete = true;
        interrupt = halves === 2;
        if (!interrupt) rows++;
        job = null;
      }
    }
  }
  if (launch) {
    assert.equal(before[id['dma.armed']], 1);
    assert.equal(before[id['dma.control']], launch.halves === 2 ? 0xd400 : 0xa200);
    assert.equal(before[id['cpu.r7']], phases[launch.halves === 2 ? pass : pass - 1]);
    job = launch;
    unit = phase = 0;
  }
  assert.equal(before[id['dma.complete']], Number(complete));
  assert.equal(before[id['dma.request']], Number(interrupt));
  if (interrupt) {
    assert.equal(after[id['irq.pending']], 1 << 11);
    assert.equal(after[id['irq.line']], 1);
  }
  if (before[id['irq.pending']] && !after[id['irq.pending']]) {
    assert.equal(before[id.bus_address], 0x04000203);
    assert.equal(after[id['irq.line']], 0);
    acknowledgements++;
  }
}
assert.equal(job, null);
assert.equal(rows, 64 * phases.length);
assert.equal(words, 960 * phases.length);
assert.equal(acknowledgements, phases.length);
assert.equal(waits, 9);
console.log('Passed four waterfall scans, 256 HBlank rows, four VBlank copies, DMA stalls, IRQs, acceleration and pause.');
