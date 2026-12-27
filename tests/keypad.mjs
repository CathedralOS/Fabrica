// Decode the panel independently of the Thumb program. Check every changed
// button and both digits, including the transition from 99 to 00.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'samples/thumb/board.fab', path = 'samples/thumb/keypad.rom';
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
  assert.ok(pos < 0x8000 && word(pos + 2) < 0x8000);
  background.fill(word(pos + 2), used, used + word(pos));
  used += word(pos);
}
assert.equal(used, video.length);
const covered = new Set();
const patches = Array.from({length: 24}, (_, bit) => {
  const runs = [];
  for (let pos = word(0x8000 + bit * 2); word(pos + 2); pos += 8) {
    const start = word(pos), end = start + word(pos + 2);
    const off = word(pos + 4), on = word(pos + 6);
    assert.ok(pos >= 0x8040 && end <= video.length && on < 0x8000 && off !== on);
    for (let i = start; i < end; i++) {
      assert.equal(background[i], off);
      assert.ok(!covered.has(i));
      covered.add(i);
    }
    runs.push({start, end, on});
  }
  assert.ok(runs.length > 0);
  return runs;
});
const digits = [63, 6, 91, 79, 102, 109, 125, 7, 127, 111];
function check(pressed, count) {
  const segments = digits[count % 10] | (digits[Math.floor(count / 10)] << 7);
  const bits = pressed | (segments << 10);
  const expected = background.slice();
  patches.forEach((runs, i) => {
    if (bits & (1 << i))
      for (const {start, end, on} of runs) expected.fill(on, start, end);
  });
  assert.equal(after[id['cpu.r7']], count);
  assert.equal(after[id['irq.pending']], 0);
  assert.equal(after[id['cpu.fault']], 0);
  assert.deepEqual(video, expected);
}

const keys = ['action', 'button_b', 'button_select', 'button_start', 'right',
              'left', 'up', 'down', 'shoulder_r', 'shoulder_l'];
function drive(pressed) {
  keys.forEach((key, i) => after[id[key]] = (pressed >> i) & 1);
  step();
  assert.equal(before[id.keys], 1023 - pressed);
}
function run(clocks) {
  for (let i = 0; i < clocks; i++) stepHeld();
}
run(197120);
assert.deepEqual(video, background);
assert.equal(after[id.enabled], 0);
assert.equal(after[id['keypad.control']], 0xc003);
run(47880);
assert.equal(after[id.enabled], 1);
check(0, 0);

// The high byte IF store cannot clear the line until the stalled bus accepts it.
drive(0x213);
assert.equal(before[id['keypad.request']], 1);
run(16);
after[id.stall] = 1;
step();
run(5);
assert.equal(before[id['cpu.address']], 0x04000203);
assert.equal(before[id.commit], 0);
assert.equal(after[id['irq.line']], 1);
after[id.stall] = 0;
step();
assert.equal(before[id.commit], 1);
assert.equal(after[id['irq.line']], 0);
run(60000);
check(0x213, 1);
for (let i = 0; i < keys.length; i++) {
  drive(1 << i);
  run(48000);
  check(1 << i, 1);
}

// Release for one clock. Even when software misses the temporary
// KEYINPUT change, IF records the new A+B condition for the next poll.
for (let n = 2; n <= 100; n++) {
  drive(1);
  drive(3);
  assert.equal(before[id['keypad.request']], 1);
  run(22000);
  check(3, n % 100);
}
console.log('Passed Thumb keypad input, stalled IF, full video RAM and counter rollover.');
