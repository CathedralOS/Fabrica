// Exercise the combined RAM address space, packed snapshots and Wasm page boundaries.
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {encodeTrace, readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const dir = mkdtempSync(join(tmpdir(), 'fabrica-ram-'));
function file(name, bytes) {
  const path = join(dir, name);
  writeFileSync(path, bytes);
  return path;
}

function snapshot(board, first, ...flags) {
  const bytes = execFileSync(cli, ['trace', board, '--from', String(first), '--edges', String(first + 2), ...flags],
    {maxBuffer: 2 * 1024 * 1024});
  const trace = readTrace(bytes);
  assert.equal(trace.previous.edge, first - 1);
  assert.deepEqual(trace.edges.map(row => row.edge), [first, first + 1]);
  assert.deepEqual(encodeTrace(trace), bytes);
  return trace;
}

// Every bank uses the low bits of the same 16-bit port. Accessing FFFF
// therefore writes the last word of every bank, including the last page.
function layout(widths, romBits, wide, pages) {
  const rows = ['address 16 input', 'data 32 input', 'write 1 input'];
  for (const [i, bits] of widths.entries()) {
    rows.push('a' + i + ' ' + bits + ' slice address 0',
      'bank' + i + ' 32 ram a' + i + ' a' + i + ' data write');
  }
  if (romBits) rows.push('lookup ' + romBits + ' slice address 0', 'byte 8 rom lookup');
  if (wide) while (rows.length <= 256) rows.push('extra' + rows.length + ' 1 const 0');
  const board = file('layout.fab', rows.join('\n'));
  const module = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
  const {memory, init, step} = new WebAssembly.Instance(module).exports;
  assert.equal(memory.buffer.byteLength, pages * 65536);
  assert.throws(() => memory.grow(1), RangeError);
  const slots = signalSlots(rows.length);
  const signals = new Uint32Array(memory.buffer, 0, slots);
  const rom = new Uint8Array(memory.buffer, slots * 8, wide || romBits > 8 ? 65536 : 256);
  const words = widths.reduce((n, bits) => n + 2 ** bits, 0);
  const ram = new Uint32Array(memory.buffer, rom.byteOffset + rom.length, words);
  rom.fill(0x5a);
  ram.fill(0xdeadbeef);
  init();
  assert.ok(ram.every(v => v === 0));
  signals.set([65535, 0xffffffff, 1]);
  step();
  const expected = new Uint32Array(words);
  let end = 0;
  for (const bits of widths) {
    end += 2 ** bits;
    expected[end - 1] = 0xffffffff;
  }
  assert.deepEqual(ram, expected);
  const banks = rows.flatMap((row, i) => row.startsWith('bank') ? [i] : []);
  for (const i of banks) assert.equal(signals[i], 0);
  signals[1] = 0x80000000;
  step();
  for (const i of banks) assert.equal(signals[i], 0xffffffff);
  assert.equal(ram[words - 1], 0x80000000);
  if (romBits) assert.equal(signals[rows.indexOf('byte 8 rom lookup')], 0x5a);
  init();
  assert.ok(ram.every(v => v === 0));
  assert.ok(rom.every(v => v === 0x5a));
  for (const i of banks) assert.equal(signals[i], 0);
}

try {
  const full = file('full.fab', [
    'address 16 reg 0 next', 'one 16 const 1', 'next 16 add address one',
    'high 16 const 65535', 'data 32 concat high address', 'enable 1 const 1',
    'memory 32 ram address address data enable', 'x 8 slice address 0',
    'y 8 slice address 8', 'color 15 slice address 0'
  ].join('\n'));
  const image = snapshot(full, 65536, '--raster', 'color', 'x', 'y', 'enable', '256', '256');
  assert.equal(image.words.length, 65536);
  assert.equal(image.words[65535], 0xffffffff);
  assert.ok(image.words.every((word, i) => word === 0xffff0000 + i));
  assert.equal(image.pixels.length, 65536);
  assert.ok(image.pixels.every((pixel, i) => pixel === i % 32768));
  const memory = image.nodes.findIndex(n => n.name === 'memory');
  assert.equal(image.edges[0].after[memory], 0xffff0000);

  // The 8192-word bank starts eight words into the first block. Two
  // global 4096-word boundaries split it, leaving a 12-word final block.
  const mixed = file('mixed.fab', [
    'index 13 reg 0 next', 'one 13 const 1', 'next 13 add index one', 'enable 1 const 1',
    'a 3 slice index 0', 'small 8 slice index 0', 'front 8 ram a a small enable',
    'wide 16 concat a index', 'middle 16 ram index index wide enable',
    'b 2 slice index 0', 'bit 1 bit index 0', 'tail 1 ram b b bit enable'
  ].join('\n'));
  const segment = snapshot(mixed, 8192);
  assert.equal(segment.words.length, 8204);
  assert.deepEqual(segment.words.slice(0, 8), [248, 249, 250, 251, 252, 253, 254, 255]);
  assert.ok(segment.words.slice(8, -4).every((word, i) => word === (i % 8) * 8192 + i));
  assert.deepEqual(segment.words.slice(-4), [0, 1, 0, 1]);

  // Each bank contains a distinct five-byte varuint at every address.
  // The FTR3 snapshot has 64 RAM blocks, then 16 display blocks.
  const four = file('four.fab', [
    'address 16 reg 0 next', 'one 16 const 1', 'next 16 add address one',
    'enable 1 const 1', 'x 8 slice address 0', 'y 8 slice address 8', 'color 15 slice address 0',
    ...Array.from({length: 4}, (_, i) => [
      'prefix' + i + ' 16 const ' + (65532 + i),
      'data' + i + ' 32 concat prefix' + i + ' address',
      'bank' + i + ' 32 ram address address data' + i + ' enable'
    ]).flat()
  ].join('\n'));
  const all = snapshot(four, 65536, '--raster', 'color', 'x', 'y', 'enable', '256', '256');
  assert.equal(all.words.length, 262144);
  assert.ok(all.words.every((word, i) => word === 0xfffc0000 + i));
  assert.deepEqual(all.pixels, image.pixels);

  // A final bank of two words already exceeds the budget.
  const over = file('over.fab', 'a 16 input\nb 1 input\n' +
    [0, 1, 2, 3].map(i => 'bank' + i + ' 1 ram a a b b').join('\n') +
    '\nextra 1 ram b b b b\n');
  const rejected = spawnSync(cli, ['build', over]);
  assert.equal(rejected.status, 1);
  assert.equal(rejected.stdout.length, 0);
  assert.match(rejected.stderr.toString(), /combined RAM capacity exceeds 262144 words/);

  // Expand one of the two half-sized banks in a saved circuit. The
  // three full banks following them still count towards the limit.
  const pair = file('pair.fab', [
    'a 15 input', 'b 15 input', 'e 1 input', 'c 16 input',
    'left 1 ram a a e e', 'right 1 ram b b e e',
    'one 1 ram c c e e', 'two 1 ram c c e e', 'three 1 ram c c e e'
  ].join('\n'));
  const artifact = execFileSync(cli, ['build', pair]);
  for (const [bits, reason] of [[16, /combined RAM capacity/], [17, /RAM requires matching/]]) {
    artifact[8 + 44 + 2] = bits;
    const {status, stdout, stderr} = spawnSync(cli, ['trace', file('bad.fabc', artifact)]);
    assert.equal(status, 1);
    assert.equal(stdout.length, 0);
    assert.match(stderr.toString(), reason);
  }

  // Hit an exact page end, then spill one two-word bank onto another page.
  for (const [widths, bits, wide, pages] of [
    [[13, 12, 11, 10, 8, 7, 6], 8, false, 1],
    [[13, 12, 11, 10, 9], 16, false, 2],
    [[13, 12, 11], 0, true, 2]
  ]) {
    layout(widths, bits, wide, pages);
    layout([...widths, 1], bits, wide, pages + 1);
    layout([16], bits, wide, wide || bits > 8 ? 6 : 5);
    layout([16, 16, 16, 16], bits, wide, wide || bits > 8 ? 18 : 17);
  }
  console.log('Passed 262,144 words across four RAM banks, mixed-bank snapshots, page limits and high-address replay.');
} finally {
  rmSync(dir, {recursive: true, force: true});
}
