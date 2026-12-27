// Check both independent Wasm emitters against the CLI and a four-bit oracle.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {readTrace, signalSlots} from './wire.cjs';

const [cli, root] = process.argv.slice(2);
function load(file) {
  const module = new WebAssembly.Module(readFileSync(join(root, file)));
  assert.deepEqual(WebAssembly.Module.imports(module), []);
  return new WebAssembly.Instance(module).exports;
}
const {react} = load('scenario/out/scenario.wasm');
const {read_signal: probe} = load('probe/out/probe.wasm');
const direct = load('direct.wasm');
const stride = signalSlots(6);
const before = new Uint32Array(direct.memory.buffer, stride * 4, 6);
const after = new Uint32Array(direct.memory.buffer, 0, 6);

for (let count = 0; count < 16; ++count) {
  for (const armed of [0, 1]) {
    for (let target = 0; target < 16; ++target) {
      assert.equal(react(count, armed, target), +(armed && target > 0 && count === target));
    }
  }
  for (const reset of [0, 1]) {
    assert.equal(probe(count, reset, 1, 1), reset ? 0 : (count + 1) % 16);
  }
}
for (const args of [[16, 1, 8], [8, 2, 8], [8, 1, 16]]) assert.equal(react(...args), 255);
for (const args of [[16, 0, 0, 1], [0, 2, 0, 1], [0, 0, 6, 1], [0, 0, 1, 2]]) {
  assert.equal(probe(...args), 255);
}
for (let target = 0; target < 16; ++target) {
  const args = ['trace', 'samples/counter/counter.fab', '--edges', '32'];
  if (target) args.push('--set', String(target), 'reset', '1', '--set', String(target + 1), 'reset', '0');
  const {edges, nodes} = readTrace(execFileSync(cli, args));
  assert.deepEqual(nodes.map(n => n.name), ['reset', 'count', 'one', 'zero', 'increment', 'next']);
  assert.equal(edges.length, 32);
  direct.init();
  let armed = 1;
  for (const [edge, expected] of edges.entries()) {
    const count = after[1];
    const reset = react(count, armed, target);
    assert.equal(reset, +(target > 0 && target === edge));
    after[0] = reset;
    direct.step();
    if (reset) armed = 0;
    for (const [phase, signals] of [before, after].entries()) {
      const values = phase ? expected.after : expected.before;
      assert.deepEqual([...signals], values);
      for (let i = 0; i < 6; ++i) {
        assert.equal(probe(count, reset, i, phase), values[i], 'edge ' + edge + ', ' + nodes[i].name);
      }
    }
  }
}
console.log('Counter matched all 512 edges on both sides across both Wasm compilers and the reference.');
