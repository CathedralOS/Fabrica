// Check the DMA bus and the next LCD scan against the original cartridge pixels.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'samples/thumb/board.fab', path = 'samples/thumb/train.rom';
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

init();
const word = pos => rom.readUInt16LE(pos);
const background = new Uint32Array(video.length);
let used = 0;
for (let pos = 512; word(pos); pos += 4) {
  assert.ok(pos < 0x2400 && word(pos + 2) < 0x8000);
  background.fill(word(pos + 2), used, used + word(pos));
  used += word(pos);
}
assert.equal(used, video.length);

// Only the middle band moves. A wrapped row reads its tail first,
// then starts a second transfer from the beginning of that row.
const rowPixels = 240, rows = 88, top = 30 * rowPixels;
function offset(phase, i) {
  const y = Math.floor(i / rowPixels), x = i % rowPixels;
  return 0x2400 + 2 * (320 * y + (x + phase) % 320);
}
function image(phase) {
  const frame = background.slice();
  for (let i = 0; i < rows * rowPixels; i++) frame[top + i] = word(offset(phase, i));
  return frame;
}

const frame = 228 * 1232, blank = 160 * 1232;
const phases = [0, 315, 0, 0, 5];
const drives = new Map([
  [197150, {stall: 1}], [197153, {stall: 0}], // deny the very first read
  [478014, {action: 1, right: 1}],            // reverse by five
  [522841, {stall: 1}], [522847, {stall: 0}], // deny the final write
  [758910, {right: 0}],                      // wrap forwards to zero
  [1039806, {button_b: 1}], [1320702, {button_b: 0}]
]);
const pictures = phases.map(image);
let reads = 0, writes = 0, launches = 0, interrupts = 0, samples = 0, waits = 0;
for (let edge = 0; edge < phases.length * frame + blank; edge++) {
  if (drives.has(edge)) {
    for (const [name, value] of Object.entries(drives.get(edge))) after[id[name]] = value;
    step();
  } else stepHeld();
  const pass = Math.floor(edge / frame), tick = edge % frame;
  assert.equal(after[id['cpu.fault']], 0);
  if (before[id.sample]) {
    assert.ok(pass > 0);
    const position = before[id['screen.line']] * 240 + before[id['screen.dot']];
    assert.equal(position, samples++);
    assert.equal(before[id['screen.color']], pictures[pass - 1][position]);
  }
  if (tick === blank - 1) {
    assert.equal(samples, pass ? 38400 : 0);
    samples = 0;
    if (!pass) assert.deepEqual(video, background);
  }
  if (before[id['dma.launch']]) launches++;
  if (before[id['dma.busy']]) {
    assert.equal(before[id['screen.vblank']], 1);
    assert.equal(before[id['cpu.retire']], 0);
    assert.equal(after[id.pc], before[id.pc]);
    const storing = before[id['dma.storing']];
    if (!before[id['work.ready']]) {
      waits++;
      assert.equal(before[id.write], 0);
      assert.equal(before[id['dma.complete']], 0);
    } else if (storing) {
      assert.equal(before[id.write], 1);
      assert.equal(before[id.address], top + writes);
      assert.equal(before[id.color], pictures[pass][top + writes]);
      writes++;
    } else {
      assert.equal(before[id.bus_address], 0x08000000 + offset(phases[pass], reads));
      reads++;
    }
  }
  if (before[id['dma.request']]) {
    interrupts++;
    assert.equal(writes, rows * rowPixels);
    assert.equal(after[id['irq.pending']], 1 << 11);
    assert.equal(after[id['irq.line']], 1);
  }
  if (tick === frame - 1) {
    assert.equal(launches, phases[pass] > 80 ? 2 * rows : rows);
    assert.equal(interrupts, 1);
    assert.equal(reads, rows * rowPixels);
    assert.equal(writes, reads);
    assert.equal(after[id['irq.pending']], 0);
    assert.equal(after[id['cpu.r7']], phases[pass]);
    assert.deepEqual(video, pictures[pass]);
    reads = writes = launches = interrupts = 0;
  }
}
assert.equal(waits, 9);
console.log('Passed train DMA3 transfers, reverse, wrap, pause, stalled reads and writes and five full LCD scans.');
