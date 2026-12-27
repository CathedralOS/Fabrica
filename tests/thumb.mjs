// The independent decoder sees only the cartridge. The board has to
// produce the two images by fetching instructions and committing stores.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {readTrace, signalSlots} from './wire.cjs';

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
// Hold each byte write and the signed byte read after RAM is ready.
// Then stall the run load and reset during a four-pixel store.
const events = [[33, 'stall', 1], [36, 'stall', 0], [39, 'stall', 1], [42, 'stall', 0],
  [44, 'stall', 1], [47, 'stall', 0], [66, 'stall', 1], [69, 'stall', 0],
  [70, 'stall', 1], [73, 'stall', 0], [79, 'stall', 1], [81, 'stall', 0],
  [94, 'stall', 1], [97, 'stall', 0], [98, 'stall', 1], [101, 'stall', 0],
  [102, 'stall', 1], [105, 'stall', 0], [106, 'reset', 1], [107, 'reset', 0]];
const {nodes, edges} = native('--edges', 256, ...events.flatMap(e => ['--set', ...e]));
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
const module = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step, stepHeld} = new WebAssembly.Instance(module).exports;
const stride = signalSlots(nodes.length);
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
    if (tickIndex >= 32 && tickIndex <= 47 && tickIndex !== 37) {
      const load = tickIndex >= 43;
      const high = tickIndex <= 36 || load;
      assert.equal(before[id['cpu.byte']], 1);
      assert.equal(before[id['cpu.address']], 0x03000004 + Number(high));
      assert.equal(before[id['cpu.load']], +load);
      assert.equal(before[id['work.write']], +(tickIndex === 36 || tickIndex === 42));
      assert.equal(work[2], tickIndex < 36 ? 0 : tickIndex < 42 ? 0x8000 : 0x807f);
      if (load) assert.equal(after[id['cpu.r3']], tickIndex === 47 ? 0xffffff80 : 127);
    }
    if (tickIndex === 52) assert.equal(after[id['cpu.r3']], 0xffff807f);
    if (tickIndex === 58) assert.deepEqual(work, patterns);
    if (tickIndex >= 61 && tickIndex <= 64) {
      const beat = tickIndex - 61;
      assert.equal(before[id.pc], 6);
      assert.equal(before[id['cpu.address']], 0x0800008c + beat * 2);
      assert.equal(before[id['cpu.second']], beat & 1);
      assert.equal(after[id['cpu.r1']], beat === 3 ? 0x08000094 : 0x0800008c);
      assert.equal(after[id['cpu.r2']], beat >= 1 ? 0x08000100 : 0xa55a5aa5);
      assert.equal(after[id['cpu.r3']], beat === 3 ? 0x06000000 : 0xffff807f);
    }
    if (tickIndex >= 66 && tickIndex <= 73) {
      const high = Number(tickIndex >= 70);
      assert.equal(before[id['cpu.load']], 1);
      assert.equal(before[id['cpu.second']], high);
      assert.equal(before[id['cpu.address']], 0x08000100 + high * 2);
      assert.equal(before[id.read_data], rom.readUInt16LE(256 + high * 2));
      assert.equal(after[id.pc], tickIndex === 73 ? 0x0c : 0x0a);
      assert.equal(after[id['cpu.r4']], tickIndex === 73 ? rom.readUInt32LE(256) : 0);
    }
    // The call ignores ready. Each store beat must wait for it.
    if (tickIndex === 79) assert.equal(after[id['cpu.r14']], 0x0800001a);
    if (tickIndex === 80) assert.equal(after[id.pc], 0x4e);
    if (tickIndex >= 94 && tickIndex < 106) {
      const beat = (tickIndex - 94) >> 2;
      assert.equal(before[id['cpu.store']], 1);
      assert.equal(before[id['cpu.second']], beat & 1);
      assert.equal(before[id.write], +((tickIndex - 94) % 4 === 3));
      assert.equal(before[id.address], beat);
      assert.equal(after[id.pc], 0x6e);
      assert.equal(after[id['cpu.r3']], 0x06000000);
      assert.equal(ram[beat], (tickIndex - 94) % 4 === 3 ? splash[beat] : 0);
    }
    if (tickIndex === 106) {
      assert.equal(before[id['cpu.second']], 1);
      assert.equal(before[id.write], 0);
      assert.equal(after[id['cpu.second']], 0);
      assert.equal(after[id['cpu.pc']], 0x08000000);
      assert.equal(after[id['cpu.r13']], 0);
      assert.equal(after[id['cpu.r14']], 0);
      assert.deepEqual([...ram.slice(0, 3)], splash.slice(0, 3));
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
const frame = 280896, press = 478018;
const gray = splash.map(color => ((color >>> 5) & 31) * 0x421);
const pictures = [splash, rocket, gray, rocket];
const displays = [splash, rocket, rocket, gray, rocket];
const second = press + 3 * frame, third = press + 5 * frame;
let fills = 0, writes = 0, samples = 0, scans = 0;
let size = 0, beat = 0;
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
  if (before[id.pc] === 0x80 && after[id.pc] !== 0x80) {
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
      assert.equal(beat, 0);
      assert.deepEqual([...ram.subarray(0, 38400)], pictures[fills++]);
      writes = 0;
    }
  }
  if (beat) assert.equal(before[id.write], 1);
  if (before[id.write]) {
    assert.equal(before[id.enabled], 0);
    if (!beat) {
      // Select the largest aligned group from the original colors.
      // Adjacent runs can become indistinguishable after grayscaling.
      const picture = fills % 2 ? rocket : splash;
      const same = offset => picture[writes + offset] === picture[writes];
      size = writes % 2 || !same(1) ? 1 : same(2) && same(3) ? 4 : 2;
    }
    const pc = size === 4 ? 0x6e : size === 2 ? 0x78 : writes % 2 ? 0x5c : 0x7c;
    assert.equal(before[id.pc], pc);
    assert.equal(before[id['cpu.second']], beat & 1);
    const start = 0x06000000 + 2 * (writes - beat);
    assert.equal(before[id['cpu.r3']], start);
    if (++beat === size) beat = 0;
    assert.equal(after[id['cpu.r3']], size > 1 && !beat ? start + 2 * size : start);
    assert.equal(after[id.pc], beat ? pc : pc + 2);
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

// A reset between the RAM read and byte write must cancel only the
// pending merge. Repeat with extra clocks held at the same address.
for (const delay of [0, 3]) {
  init();
  for (let i = 0; i < 36; i++) step();
  assert.equal(work[2], 0x8000);
  assert.equal(after[id['work.waiting']], 1);
  after[id.stall] = 1;
  for (let i = 0; i < delay; i++) step();
  after[id.reset] = 1;
  after[id.stall] = 0;
  step();
  assert.equal(before[id['work.write']], 0);
  assert.equal(after[id['work.waiting']], 0);
  assert.equal(work[2], 0x8000);
  after[id.reset] = 0;
  for (let i = 0; i <= 49; i++) step();
  assert.deepEqual(work, patterns);
  assert.equal(after[id.pc], 0xee);
}

// Change only the second store's lane. The high byte must no longer
// pass the signed-byte check, and the cartridge must stop before drawing.
media[0xd8] ^= 1 << 6;
init();
for (let i = 0; i < 50; i++) step();
assert.equal(work[2], 0x7f00);
assert.equal(after[id.pc], 0xb6);
assert.equal(after[id['cpu.fault']], 1);
media.set(rom);

// A small second program distinguishes the board's byte policies.
// The last ROM byte belongs to the high lane. Display control preserves
// its other lane, while a video byte replaces both lanes of the pixel.
const code = [
  0x4807, 0x7801,          // r1 = ROM[0xffff]
  0x4807, 0x2203, 0x7002,  // low control byte = 3
  0x2204, 0x7042, 0x7843,  // high control byte = 4, read high into r3
  0x4805, 0x7041,          // store r1 to odd video address
  0x4805, 0x7844,          // read high keypad byte into r4
  0xe7fe
];
const image = Buffer.from(media.buffer, media.byteOffset, media.byteLength);
code.forEach((op, i) => image.writeUInt16LE(op, 2 * i));
[0x0800ffff, 0x04000000, 0x06000000, 0x04000130].forEach((word, i) =>
  image.writeUInt32LE(word, 32 + 4 * i));
media[0xfffe] = 0x34;
media[0xffff] = 0x95;
init();
for (let i = 0; i < 24; i++) step();
assert.equal(after[id['cpu.fault']], 0);
assert.equal(after[id['cpu.r1']], 0x95);
assert.equal(after[id.control], 0x0403);
assert.equal(after[id['cpu.r3']], 4);
assert.equal(after[id['cpu.r4']], 3);
assert.equal(ram[0], 0x1595);
assert.equal(ram[1], 0);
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
console.log('Passed Thumb work RAM check, byte merges, signed loads, alias detection, stacked calls, stalled register lists, partial writes, four software fills, five visible scans, grayscale selection, held key and invalid instruction.');
