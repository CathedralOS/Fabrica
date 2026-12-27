// The independent decoder sees only the cartridge. The board has to
// produce the two images by fetching instructions and committing stores.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {readTrace} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'samples/thumb/board.fab', path = 'samples/thumb/program.rom';
const rom = readFileSync(path);
assert.equal(rom.length, 65536);
function decode(start) {
  const pixels = [];
  for (let pos = start; pos < start + 0x7f00; pos += 4) {
    const count = rom.readUInt16LE(pos);
    if (!count) {
      assert.equal(pixels.length, 38400);
      return pixels;
    }
    const color = rom.readUInt16LE(pos + 2);
    assert.ok(color < 32768 && pixels.length + count <= 38400);
    for (let i = 0; i < count; i++) pixels.push(color);
  }
  assert.fail('Missing end of picture');
}
const splash = decode(0x100), rocket = decode(0x8100);
assert.notDeepEqual(splash, rocket);

const native = (...flags) => readTrace(execFileSync(cli,
  ['trace', board, '--rom', path, ...flags.map(String)], {maxBuffer: 8 * 1024 * 1024}));
// Stall each half of the first run load and the first paired store.
// Reset between the two writes of the next pair.
const events = [[35, 'stall', 1], [38, 'stall', 0], [39, 'stall', 1], [42, 'stall', 0],
  [48, 'stall', 1], [50, 'stall', 0], [62, 'stall', 1], [65, 'stall', 0],
  [66, 'stall', 1], [69, 'stall', 0], [74, 'reset', 1], [75, 'reset', 0]];
const {nodes, edges} = native('--edges', 256, ...events.flatMap(e => ['--set', ...e]));
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
const module = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step, stepHeld} = new WebAssembly.Instance(module).exports;
const stride = nodes.length > 256 ? 1024 : 256;
const before = new Uint32Array(memory.buffer, stride * 4, nodes.length);
const after = new Uint32Array(memory.buffer, 0, nodes.length);
const media = new Uint8Array(memory.buffer, stride * 8, 65536);
const ram = new Uint32Array(memory.buffer, stride * 8 + 65536, 65536);
const work = new Uint32Array(memory.buffer, ram.byteOffset + ram.byteLength, 16384);
const patterns = new Uint32Array(work.length);
patterns.set([0xa55a, 0x5aa5]);
patterns.set([0x5aa5, 0xa55a], 16382);
media.set(rom);

// Hold the high store and delay the first read even after RAM is ready.
// No accepted store can be repeated while the bus is stopped.
const check = native('--edges', 36, '--set', 9, 'stall', 1, '--set', 12, 'stall', 0,
  '--set', 19, 'stall', 1, '--set', 22, 'stall', 0);
assert.deepEqual(check.edges.filter(row => row.before[id['work.write']]).map(row =>
  [row.edge, row.before[id['work.index']], row.before[id['cpu.data']]]),
  [[8, 16382, 0x5aa5], [12, 16383, 0xa55a], [16, 0, 0xa55a], [17, 1, 0x5aa5]]);
assert.deepEqual(check.edges.filter(row => row.before[id['work.mapped']] &&
  row.before[id['cpu.load']] && row.before[id.ready]).map(row => row.edge), [22, 24, 28, 30]);
assert.equal(check.edges[24].after[id['cpu.r3']], 0xa55a5aa5);
assert.equal(check.edges[30].after[id['cpu.r3']], 0x5aa5a55a);

const snapshot = native('--from', 25, '--edges', 26);
assert.equal(snapshot.words.length, 81920);
assert.ok(snapshot.words.slice(0, 65536).every(value => value === 0));
assert.deepEqual(snapshot.words.slice(65536), [...patterns]);

// First replay entirely with step. Then use stepHeld from the first
// settled sample after init, returning to step whenever an input changes.
for (const unchanged of [step, stepHeld]) {
  init();
  const expected = new Uint32Array(ram.length);
  assert.ok(work.every(value => value === 0));
  for (const row of edges) {
    let tick = unchanged;
    for (const [edge, name, value] of events) {
      if (row.edge !== edge) continue;
      after[id[name]] = value;
      tick = step;
    }
    tick();
    assert.equal(after[id['screen.color']], expected[before[id['screen.read']]]);
    if (before[id.write]) {
      const address = before[id.address];
      expected[address] = before[id.color];
      assert.equal(ram[address], expected[address]);
    }
    for (let i = 0; i < nodes.length; ++i) {
      assert.equal(before[i], row.before[i]);
      assert.equal(after[i], row.after[i]);
    }
    const tickIndex = row.edge;
    if (tickIndex === 24) assert.deepEqual(work, patterns);
    if (tickIndex >= 35 && tickIndex <= 42) {
      const high = Number(tickIndex >= 39);
      assert.equal(before[id['cpu.load']], 1);
      assert.equal(before[id['cpu.second']], high);
      assert.equal(before[id['cpu.address']], 0x08000100 + high * 2);
      assert.equal(before[id.read_data], rom.readUInt16LE(256 + high * 2));
      assert.equal(after[id.pc], tickIndex === 42 ? 0x0c : 0x0a);
      assert.equal(after[id['cpu.r4']], tickIndex === 42 ? rom.readUInt32LE(256) : 0);
    }
    // Ready is low during both halves of the call. Only the store waits.
    if (tickIndex === 48) assert.equal(after[id['cpu.r14']], 0x0800001a);
    if (tickIndex === 49) assert.equal(after[id.pc], 0x4e);
    if (tickIndex >= 62 && tickIndex <= 69) {
      const high = Number(tickIndex >= 66);
      assert.equal(before[id['cpu.store']], 1);
      assert.equal(before[id['cpu.second']], high);
      assert.equal(before[id.write], +(tickIndex === 65 || tickIndex === 69));
      assert.equal(before[id.address], high);
      assert.equal(after[id.pc], tickIndex === 69 ? 0x6e : 0x6c);
      assert.equal(ram[0], tickIndex >= 65 ? splash[0] : 0);
      assert.equal(ram[1], tickIndex === 69 ? splash[1] : 0);
    }
    if (tickIndex === 74) {
      assert.equal(before[id['cpu.second']], 1);
      assert.equal(before[id.write], 0);
      assert.equal(after[id['cpu.second']], 0);
      assert.equal(after[id['cpu.pc']], 0x08000000);
      assert.equal(after[id['cpu.r13']], 0);
      assert.equal(after[id['cpu.r14']], 0);
      assert.equal(ram[2], splash[2]);
      assert.equal(ram[3], 0);
      const saved = patterns.slice();
      saved.set([0x104, 0x800, 0x1b, 0x800], 16378);
      assert.deepEqual(work, saved);
    }
  }
  assert.deepEqual(ram, expected);
}

// Hold the first press through the whole second redraw. A fresh press
// must be necessary to switch back. Check every store and every scan.
init();
const frame = 280896, press = 478016;
const gray = splash.map(color => ((color >>> 5) & 31) * 0x421);
const pictures = [splash, rocket, gray, rocket];
const displays = [splash, rocket, rocket, gray, rocket];
const second = press + 3 * frame, third = press + 5 * frame;
let fills = 0, writes = 0, samples = 0, scans = 0;
let paired = 0, pending = false;
let runs = 0;
const saved = patterns.slice();
for (let edge = 0; edge < 9 * frame; edge++) {
  // Right alone cannot trigger a redraw. Release it just after the
  // second key read. Only this one picture should be gray.
  const right = edge >= second - 1000 && edge < second + 3;
  const pressed = edge >= press && edge < 4 * frame ||
    edge >= second && edge < second + 32 || edge >= third;
  if (after[id.action] === +pressed && after[id.right] === +right) stepHeld();
  else {
    after[id.action] = +pressed;
    after[id.right] = +right;
    step();
  }
  assert.equal(after[id['cpu.fault']], 0);
  if (before[id['cpu.load']] && before[id.at_keys])
    assert.equal(before[id.read_data], 0x3ff - Number(pressed) - 16 * Number(right));
  // Every drawing call borrows r2 as a scratch register. Check the
  // stacked pointer against the ROM stream, independently of the CPU.
  if (before[id.pc] === 0x4e && before[id['work.write']]) {
    const half = before[id['work.index']] - 16378;
    if (half === 0) {
      const next = (fills % 2 ? 0x8100 : 0x100) + 4 * ++runs;
      saved.set([next, 0x800, 0x1b, 0x800], 16378);
    }
    assert.ok(half >= 0 && half < 4);
    assert.equal(before[id['cpu.data']], saved[16378 + half]);
  }
  if (before[id.pc] === 0x7c && after[id.pc] !== 0x7c) {
    assert.equal(after[id['cpu.pc']], 0x0800001a);
    assert.equal(after[id['cpu.r13']], 0x03007ffc);
    assert.equal(after[id['cpu.r2']], 0x08000000 + saved[16378]);
  }
  if (before[id.configure]) {
    assert.ok(before[id['screen.line']] >= 160);
    assert.equal(after[id.control], before[id.enabled] ? 0 : 0x403);
    if (after[id.enabled]) {
      assert.equal(writes, 38400);
      assert.ok(runs > 0);
      assert.equal(rom.readUInt16LE(saved[16378]), 0);
      assert.deepEqual(work, saved);
      runs = 0;
      assert.equal(pending, false);
      // Every aligned pair with the same color should use one STR.
      const original = fills % 2 ? rocket : splash;
      let expected = 0;
      for (let i = 0; i < 38400; i += 2)
        if (original[i] === original[i + 1]) expected += 2;
      assert.equal(paired, expected);
      paired = 0;
      assert.deepEqual([...ram.subarray(0, 38400)], pictures[fills++]);
      writes = 0;
    }
  }
  if (pending) assert.equal(before[id.write], 1);
  if (before[id.write]) {
    assert.equal(before[id.enabled], 0);
    const pair = before[id.pc] === 0x6c;
    assert.equal(before[id['cpu.second']], Number(pending));
    if (pair) {
      assert.equal(writes % 2, Number(pending));
      pending = !pending;
      paired++;
    } else {
      assert.equal(pending, false);
      assert.equal(before[id.pc], writes % 2 ? 0x5c : 0x78);
    }
    assert.equal(before[id['cpu.r13']], 0x03007ff4);
    assert.equal(before[id['cpu.r14']], fills === 2 ? 0x08000059 : 0x0800001b);
    assert.equal(before[id['cpu.address']], 0x06000000 + 2 * writes);
    assert.equal(before[id.color], pictures[fills][writes]);
    writes++;
  }
  if (before[id.sample]) {
    const expected = displays[scans];
    assert.equal(before[id['screen.read']], samples);
    assert.equal(before[id['screen.color']], expected[samples++]);
    if (samples === 38400) {
      ++scans;
      samples = 0;
    }
  }
}
assert.deepEqual([fills, writes, scans, samples], [4, 0, 5, 0]);
assert.ok(ram.subarray(38400).every(v => v === 0));

assert.deepEqual(work, saved);

// Point SP at the first word instead of the last, then just beyond the
// mapped window. The cartridge must detect both errors before drawing.
for (const low of [0, 0x8000]) {
  media[0xc0] = 0;
  media[0xc1] = low >> 8;
  init();
  for (let i = 0; i < 40; i++) {
    step();
    assert.equal(before[id.write], 0);
  }
  assert.equal(after[id.pc], 0xb6);
  assert.equal(after[id['cpu.fault']], 1);
}
media.set(rom);

// Replace the first halfword with the reserved conditional branch.
// Fetching it must stop at the cartridge base without a display write.
media[0] = 0; media[1] = 0xde;
init();
for (let i = 0; i < 16; i++) {
  step();
  assert.equal(after[id['cpu.fault']], 1);
  assert.equal(after[id['cpu.pc']], 0x08000000);
  assert.equal(before[id.commit], 0);
}
console.log('Passed Thumb work RAM check, alias detection, stacked calls, stalled word transfers, partial writes, four software fills, five visible scans, grayscale selection, held key and invalid instruction.');
