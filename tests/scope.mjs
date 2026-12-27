// Reconstruct the blank grid from ROM. Only the three traces come from
// timer readings. Predict them from the periods, independently of the CPU.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'samples/thumb/board.fab', path = 'samples/thumb/scope.rom';
const rom = readFileSync(path);
assert.equal(rom.length, 65536);
function picture(mode) {
  const pixels = [];
  const start = mode * 32768;
  for (let offset = start + 512; offset < start + 32768; offset += 4) {
    const count = rom.readUInt16LE(offset);
    if (!count) break;
    assert.ok(count <= 38400 - pixels.length);
    pixels.push(...Array(count).fill(rom.readUInt16LE(offset + 2)));
  }
  assert.equal(pixels.length, 38400);
  const colors = [0x7f88, 0x2edf, 0x7e5a];
  for (const [channel, color] of colors.entries()) {
    assert.ok(!pixels.some((v, i) => v === color && i % 240 >= 32), 'trace must start empty');
    const period = (8 << mode) * 4 ** channel;
    for (let sample = 1; sample <= 192; sample++) {
      const first = 32 + channel * 42;
      const change = sample % (period / 2) === 0;
      const high = sample % period >= period / 2;
      const y = first + (high || change ? 0 : 18);
      for (let j = 0; j < (change ? 20 : 2); j++)
        pixels[240 * (y + j) + 31 + sample] = color;
    }
  }
  return pixels;
}

const {nodes} = readTrace(execFileSync(cli, ['trace', board, '--rom', path, '--edges', '1']));
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
const stride = signalSlots(nodes.length);
const module = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step, stepHeld} = new WebAssembly.Instance(module).exports;
const after = new Uint32Array(memory.buffer, 0, nodes.length);
const before = new Uint32Array(memory.buffer, stride * 4, nodes.length);
new Uint8Array(memory.buffer, stride * 8, rom.length).set(rom);
const expected = [picture(0), picture(1)];
const display = new Uint16Array(38400);
init();
let captures = 0, scans = 0, samples = 0, cleared = 0, start;
let firstWrapAck;
for (let edge = 0; edge < 1040000; edge++) {
  // Delay the acknowledgement at the first four-way overflow. Hold A
  // through one redraw to check that it cannot retrigger on a held key.
  if (edge === 247179 || edge === 247185 || edge === 500000 || edge === 990000) {
    after[id.stall] = +(edge === 247179);
    after[id.action] = +(edge === 500000);
    step();
  } else stepHeld();
  assert.equal(after[id['cpu.fault']], 0);
  if (before[id.commit] && before[id['timers.mapped']] &&
      before[id['cpu.address']] === 0x04000102 && after[id['timers.t0.control']]) {
    start = edge;
    assert.equal(after[id['timers.t0.control']], 0xc1);
    assert.equal(after[id['timers.t1.count']], 65536 - (8 << captures));
    assert.equal(after[id['irq.enabled']], 8);
    assert.equal(after[id['irq.master']], 1);
  }
  if (before[id['timers.overflow']]) {
    samples++;
    const period = 8 << captures;
    assert.equal(edge, start + samples * 512);
    assert.equal(before[id['timers.overflow']], 1 + 2 * +(samples % period === 0) +
      4 * +(samples % (4 * period) === 0) + 8 * +(samples % (16 * period) === 0));
    assert.equal(before[id['timers.requests']], 1);
    assert.equal(after[id['irq.pending']], 8);
    assert.equal(after[id['irq.line']], 1);
  }
  if (before[id['irq.line']]) {
    const accepted = before[id.commit] && before[id['irq.mapped']];
    assert.equal(after[id['irq.pending']], accepted ? 0 : 8);
    if (accepted) {
      assert.equal(before[id['cpu.address']], 0x04000202);
      assert.equal(before[id['cpu.data']] & 255, 8);
      cleared++;
      if (!captures && samples === 128) firstWrapAck = edge;
    }
  }
  if (before[id.configure] && after[id.enabled]) {
    assert.equal(samples, 192);
    assert.equal(cleared, samples);
    assert.ok(before[id['screen.line']] >= 160);
    captures++;
    samples = cleared = 0;
  }
  if (before[id.sample]) {
    const i = before[id['screen.line']] * 240 + before[id['screen.dot']];
    display[i] = before[id['screen.color']];
    if (i === 38399) {
      assert.deepEqual([...display], expected[scans]);
      scans++;
    }
  }
}
assert.equal(captures, 2);
assert.equal(scans, 2);
assert.equal(firstWrapAck, 247185);
assert.equal(after[id.enabled], 1);
console.log('Passed two timer sweeps, cascaded requests, stalled IF acknowledgement and 76,800 LCD samples.');
