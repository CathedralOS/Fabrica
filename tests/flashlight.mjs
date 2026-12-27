import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readInspectionCatalog } from '../source/distribution/inspector/catalog.js';
import { readProperties, propertyGroups } from '../source/distribution/inspector/properties.js';
import { readTrace, signalSlots } from './wire.cjs';

const [cli, root] = process.argv.slice(2);
function load(file) {
  const module = new WebAssembly.Module(readFileSync(join(root, file)));
  assert.deepEqual(WebAssembly.Module.imports(module), []);
  return new WebAssembly.Instance(module).exports;
}
const { advance, capture, read } = load('browser/out/flashlight.wasm');
const { properties } = readInspectionCatalog(readFileSync(join(root, 'components.fic')));
assert.equal(properties.length, 18);
const registerGroups = propertyGroups(properties, 'controller');
assert.deepEqual(registerGroups.map(({ label }) => label), ['Registers']);
assert.deepEqual(registerGroups[0].fields.map(({ label }) => label), ['Program counter', 'Reset', 'Output pin']);
const seen = new Set();
const initial = readProperties(properties, (selector) => {
  assert.ok(!seen.has(selector), 'shared selectors only need one query');
  seen.add(selector);
  return read(selector, 29, 1, 1, 1, 33);
});
assert.equal(seen.size, 15);
assert.ok(Object.isFrozen(initial) && Object.values(initial).every(Object.isFrozen));
assert.deepEqual(registerGroups[0].fields.map((field) => field.read({ values: initial })), [1, 0, 1]);
assert.throws(() => readProperties(properties, () => 2), /supply.powered/);
assert.throws(() => readProperties(properties, () => -1), /supply.powered/);
assert.throws(() => readProperties(properties, () => 0.5), /supply.powered/);
assert.throws(() => readProperties(properties, () => NaN), /supply.powered/);
assert.equal(read(0xffffffff, 29, 1, 1, 1, 33), -1);
for (const args of [[256, 1, 1, 1, 0], [0, 3, 1, 1, 0], [0, 1, 3, 1, 0], [0, 1, 1, 2, 0], [0, 1, 1, 1, 256]])
  assert.equal(read(0, ...args), -1);
const direct = load('direct.wasm');
const count = 22;
const before = new Uint32Array(direct.memory.buffer, signalSlots(count) * 4, count);
const after = new Uint32Array(direct.memory.buffer, 0, count);

for (const args of [
  [8, 1, 1, 1, 0],
  [0, 3, 1, 1, 0],
  [0, 1, 3, 1, 0],
  [0, 1, 1, 2, 0],
  [0, 1, 1, 1, 256],
]) {
  assert.equal(advance(...args), 256);
  assert.equal(capture(...args), -1);
}

// Independent instruction semantics for every valid request, including
// states unreachable in a particular firmware image.
let requests = 0;
for (let image = 0; image < 256; ++image) {
  for (let state = 0; state < 8; ++state) {
    const pc = state & 3,
      pin = state >> 2;
    const opcode = (image >> (pc * 2)) & 3;
    const next = [pin, 1, 0, 1 - pin][opcode];
    for (const a of [0, 1, 2])
      for (const b of [0, 1, 2])
        for (const closed of [0, 1]) {
          const missing = !a || !b,
            reversed = a === 2 || b === 2;
          const power = +(closed && !missing && !reversed);
          const expected = power ? 16 + next * 12 + ((pc + 1) % 4) : 128 + missing * 32 + reversed * 64;
          assert.equal(advance(state, a, b, closed, image), expected);
          const action = power ? opcode : 4;
          assert.equal(capture(state, a, b, closed, image), expected | (action << 8));
          const values = readProperties(properties, (selector) => read(selector, expected, a, b, closed, image));
          assert.equal(values.cellA.position, a);
          assert.equal(values.cellB.position, b);
          assert.equal(values.switch.closed, closed);
          assert.equal(values.supply.powered, power);
          assert.equal(values.contacts.missing, +missing);
          assert.equal(values.contacts.reversed, +reversed);
          assert.equal(values.controller.pc, power ? (pc + 1) % 4 : 0);
          assert.equal(values.controller.reset, 1 - power);
          assert.equal(values.controller.pin, power * next);
          assert.equal(values.pcRegister.pc, values.controller.pc);
          assert.equal(values.pcRegister.reset, values.controller.reset);
          assert.equal(values.pinRegister.pin, values.controller.pin);
          assert.equal(values.led.lit, power * next);
          assert.equal(values.firmware.image, image);
          for (let index = 0; index < 4; ++index)
            assert.equal(values.firmware['slot' + index], (image >> (2 * index)) & 3);
          direct.init();
          after.set([power, image, pc, pin]);
          direct.step();
          assert.equal(before[2], pc);
          assert.equal(before[13], opcode);
          assert.deepEqual(
            [...after.slice(2, 6)],
            [expected & 3, (expected >> 2) & 1, (expected >> 3) & 1, 1 - power],
          );
          requests++;
        }
  }
}

const args = ['trace', 'samples/flashlight/controller.fab', '--edges', '18'];
for (const [tick, name, value] of [
  [0, 'image', 33],
  [1, 'power', 1],
  [6, 'power', 0],
  [7, 'image', 255],
  [8, 'power', 1],
  [16, 'power', 0],
]) {
  args.push('--set', String(tick), name, String(value));
}
const { nodes, edges } = readTrace(execFileSync(cli, args));
assert.equal(nodes.length, count);
assert.deepEqual(
  nodes.slice(0, 6).map((n) => n.name),
  ['power', 'image', 'pc', 'pin', 'led', 'reset'],
);
assert.equal(nodes[13].name, 'opcode');
assert.equal(edges.length, 18);
direct.init();
let retained = 0;
for (const edge of edges) {
  const [power, image] = edge.before;
  const result = advance(retained, 1, 1, power, image);
  assert.equal(capture(retained, 1, 1, power, image) >> 8, power ? edge.before[13] : 4);
  retained = result & 7;
  after.set([power, image]);
  direct.step();
  assert.deepEqual([...before], edge.before);
  assert.deepEqual([...after], edge.after);
  assert.equal(result, after[2] + after[3] * 4 + after[4] * 8 + power * 16 + after[5] * 128);
}
console.log(
  requests +
    ' flashlight transitions matched across both Wasm compilers and all reference trace signals agreed.',
);
