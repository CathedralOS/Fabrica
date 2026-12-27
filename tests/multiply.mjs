// Test every result width on the same edges. The low W bits of a product
// depend only on the low W bits of each input.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const dir = mkdtempSync(join(tmpdir(), 'fabrica-multiply-'));
try {
  const board = join(dir, 'products.fab');
  const rows = ['a 32 input', 'b 32 input'];
  for (let w = 1; w <= 32; ++w) {
    rows.push(`x${w} ${w} slice a 0`, `y${w} ${w} slice b 0`, `p${w} ${w} mul x${w} y${w}`);
  }
  rows.push('last 32 reg 0 p32', 'chained 32 mul last b');
  writeFileSync(board, rows.join('\n'));

  // Include products that lose low bits in floating-point arithmetic.
  const pairs = [[0, 0xffffffff], [1, 0x80000000], [0x80000000, 2],
    [0xffff, 0x10001], [0x10000, 0x10000], [0xaaaaaaab, 0x55555555]];
  for (let w = 1; w <= 32; ++w) {
    const mask = 2 ** w - 1;
    pairs.push([mask, mask], [mask, 3], [mask - 1, 0xffffffed]);
  }
  const args = ['trace', board, '--edges', String(pairs.length)];
  pairs.forEach(([a, b], i) => {
    args.push('--set', String(i), 'a', String(a), '--set', String(i), 'b', String(b));
  });
  const {nodes, edges} = readTrace(execFileSync(cli, args));
  const index = Object.fromEntries(nodes.map((n, i) => [n.name, i]));
  const saved = join(dir, 'products.fabc');
  writeFileSync(saved, execFileSync(cli, ['build', board]));
  const module = new WebAssembly.Module(execFileSync(cli, ['wasm', saved]));
  const {memory, init, step, stepHeld} = new WebAssembly.Instance(module).exports;
  const slots = signalSlots(nodes.length);
  const after = new Uint32Array(memory.buffer, 0, slots);
  const before = new Uint32Array(memory.buffer, slots * 4, slots);
  const low = (bits, value) => Number(BigInt.asUintN(bits, value));
  init();
  let last = 0;
  assert.equal(edges.length, pairs.length);
  for (const row of edges) {
    const [a, b] = pairs[row.edge];
    const product = BigInt(a) * BigInt(b);
    after[index.a] = a;
    after[index.b] = b;
    step();
    for (const values of [row.before, before, row.after, after]) {
      for (let w = 1; w <= 32; ++w)
        assert.equal(values[index['p' + w]], low(w, product), `${a} × ${b} at width ${w}`);
    }
    for (const values of [row.before, before]) {
      assert.equal(values[index.last], last);
      assert.equal(values[index.chained], low(32, BigInt(last) * BigInt(b)));
    }
    last = low(32, product);
    for (const values of [row.after, after]) {
      assert.equal(values[index.last], last);
      assert.equal(values[index.chained], low(32, product * BigInt(b)));
    }
    stepHeld();
    assert.equal(after[index.chained], low(32, product * BigInt(b)));
  }

  // Exhaust all pairs of bytes in Wasm, checking both truncation and the full product.
  for (let a = 0; a < 256; ++a) {
    after[index.a] = a;
    for (let b = 0; b < 256; ++b) {
      after[index.b] = b;
      step();
      const product = BigInt(a) * BigInt(b);
      assert.equal(after[index.p8], low(8, product));
      assert.equal(after[index.p16], Number(product));
    }
  }
  console.log('Passed wrapping multiplication at widths 1–32 and all 65,536 byte pairs.');
} finally {
  rmSync(dir, {recursive: true, force: true});
}
