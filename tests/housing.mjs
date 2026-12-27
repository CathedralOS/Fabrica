import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { evaluateHousing } from '../samples/flashlight/housing.js';
import { print3mf } from '../source/manufacturing/three-mf.js';

const wasm = process.argv[2];
const { measure } = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm))).exports;
for (const gap of [-2147483648, -50, 1, 375, 601, 650, 2147483647]) {
  assert.equal(measure(gap, 0, 0), -9999);
  assert.throws(() => evaluateHousing(measure, gap), RangeError);
}
for (const [part, field] of [
  [0, 12],
  [-1, 0],
  [3, 0],
  [1, 17],
  [2, 13],
  [1, -1],
  [2, 2147483647],
]) {
  assert.equal(measure(400, part, field), -9999);
}

for (let gap = 0; gap <= 600; gap += 50) {
  const model = evaluateHousing(measure, gap);
  assert.equal(model.ok, gap >= 350);
  assert.equal(model.cell, 0.42);
  assert.equal(model.stack, 0.76);
  assert.equal(model.joint, (gap - 250) / 1000);
  assert.equal(model.wall, Math.min(2150, 2350 - gap) / 1000);
  assert.deepEqual(model.parts[1].profile[2], [14.4, (10200 + gap) / 1000]);
}

for (const profile of [
  [],
  [
    [0, 2],
    [1, 2],
    [0, 0],
  ],
  [
    [0, 1],
    [1, 1],
    [1, 2],
    [0, 2],
  ], // Inverted winding
  [
    [0, 2],
    [1, 2],
    [1, 2],
    [0, 1],
  ], // Zero-length edge
  [
    [0, 2],
    [1, 2],
    [0.5, 2],
    [0, 1],
  ], // Doubled back
  [
    [0, 2],
    [1, 1],
    [1, 2],
    [0, 1],
  ], // Crossing edges
  [
    [0, 2],
    [1, Infinity],
    [0, 1],
  ],
])
  assert.throws(() => print3mf([{ name: 'Invalid', profile }]));

const temp = mkdtempSync(join(tmpdir(), 'flashlight-'));
try {
  const path = join(temp, 'sample.3mf');
  const run = (gap) => spawnSync(process.execPath, ['samples/flashlight/print.mjs', wasm, path, String(gap)]);
  writeFileSync(path, 'keep');
  for (const gap of [0, 300, 375, 650]) {
    assert.equal(run(gap).status, 1);
    assert.equal(readFileSync(path, 'utf8'), 'keep');
  }
  for (const gap of [350, 400, 600]) {
    const result = run(gap);
    assert.equal(result.status, 0, result.stderr.toString());
    const bytes = print3mf(evaluateHousing(measure, gap).parts);
    assert.deepEqual(readFileSync(path), Buffer.from(bytes));
    const check = spawnSync('python3', ['tests/flashlight_print.py', path, String(gap)]);
    assert.equal(check.status, 0, check.stderr.toString());
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
console.log('Housing inputs, rejection, output preservation and exported fit range passed.');
