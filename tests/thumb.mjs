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
const events = [[8, 'stall', 1], [11, 'stall', 0], [12, 'stall', 1], [15, 'stall', 0],
  [21, 'stall', 1], [35, 'stall', 0], [36, 'stall', 1], [39, 'stall', 0],
  [44, 'reset', 1], [45, 'reset', 0]];
const {nodes, edges} = native('--edges', 256, ...events.flatMap(e => ['--set', ...e]));
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
const module = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step, stepHeld} = new WebAssembly.Instance(module).exports;
const stride = nodes.length > 256 ? 1024 : 256;
const before = new Uint32Array(memory.buffer, stride * 4, nodes.length);
const after = new Uint32Array(memory.buffer, 0, nodes.length);
const media = new Uint8Array(memory.buffer, stride * 8, 65536);
const ram = new Uint32Array(memory.buffer, stride * 8 + 65536, 65536);
media.set(rom);
// First replay entirely with step. Then use stepHeld from the first
// settled sample after init, returning to step whenever an input changes.
for (const unchanged of [step, stepHeld]) {
  init();
  const expected = new Uint32Array(ram.length);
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
    if (tickIndex >= 8 && tickIndex <= 15) {
      const high = Number(tickIndex >= 12);
      assert.equal(before[id['cpu.load']], 1);
      assert.equal(before[id['cpu.second']], high);
      assert.equal(before[id['cpu.address']], 0x08000100 + high * 2);
      assert.equal(before[id.read_data], rom.readUInt16LE(256 + high * 2));
      assert.equal(after[id.pc], tickIndex === 15 ? 0x0c : 0x0a);
      assert.equal(after[id['cpu.r4']], tickIndex === 15 ? rom.readUInt32LE(256) : 0);
    }
    // Ready is low during both halves of the call. Only the store waits.
    if (tickIndex === 21) assert.equal(after[id['cpu.r14']], 0x0800001a);
    if (tickIndex === 22) assert.equal(after[id.pc], 0x4e);
    if (tickIndex >= 32 && tickIndex <= 39) {
      const high = Number(tickIndex >= 36);
      assert.equal(before[id['cpu.store']], 1);
      assert.equal(before[id['cpu.second']], high);
      assert.equal(before[id.write], +(tickIndex === 35 || tickIndex === 39));
      assert.equal(before[id.address], high);
      assert.equal(after[id.pc], tickIndex === 39 ? 0x6e : 0x6c);
      assert.equal(ram[0], tickIndex >= 35 ? splash[0] : 0);
      assert.equal(ram[1], tickIndex === 39 ? splash[1] : 0);
    }
    if (tickIndex === 44) {
      assert.equal(before[id['cpu.second']], 1);
      assert.equal(before[id.write], 0);
      assert.equal(after[id['cpu.second']], 0);
      assert.equal(after[id['cpu.pc']], 0x08000000);
      assert.equal(after[id['cpu.r8']], 0);
      assert.equal(after[id['cpu.r14']], 0);
      assert.equal(ram[2], splash[2]);
      assert.equal(ram[3], 0);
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
let paired = 0, pending = false;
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
  if (before[id.configure]) {
    assert.ok(before[id['screen.line']] >= 160);
    assert.equal(after[id.control], before[id.enabled] ? 0 : 0x403);
    if (after[id.enabled]) {
      assert.equal(writes, 38400);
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
    assert.equal(before[id['cpu.r8']], 0x0800001b);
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
console.log('Passed Thumb boot, stalled word transfers, partial writes, four software fills, five visible scans, grayscale selection, held key and invalid instruction.');
