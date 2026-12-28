import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkComponent } from './scenario-component.mjs';
import wire from './wire.cjs';
import origins from '../source/distribution/inspector/origins.js';
import runner from '../samples/handheld/scenario/run.js';

const [omega, cli, root] = process.argv.slice(2);
checkComponent(omega, join(root, 'component.psi'), join(root, 'verify/check.psi'),
  'InvertPicture', 'react', ['Observation']);
const image = 'samples/handheld/program.rom';
const board = 'samples/handheld/board.fab';
const rom = readFileSync(image);
const script = readFileSync(join(root, 'browser/out/button.wasm'));
const direct = readFileSync(join(root, 'direct.wasm'));
const html = readFileSync(root + '.html');
const bytes = readFileSync(root + '.ftrace');
const { nodes } = wire.readTrace(bytes);
const locations = origins.readSignalOrigins(wire.embedded(html, 'boardOrigins'));
assert.deepEqual(locations.signals.map((s) => s.name), nodes.map((n) => n.name));
const button = nodes.findIndex((s) => s.name === 'button');
assert.deepEqual(wire.embedded(html, 'buttonScript'), script);
assert.deepEqual(wire.embedded(html, 'trace'), bytes);
const engine = wire.readEngine(wire.embedded(html, 'engine'));
assert.deepEqual(Buffer.from(engine.wasm), direct);
assert.deepEqual(Buffer.from(engine.media), rom);
assert.deepEqual(engine.inputs, [[224, button, 1], [513, button, 0]]);
const { react } = new WebAssembly.Instance(new WebAssembly.Module(script)).exports;
for (const args of [[256, 12, 20, 0], [16, -1, 20, 0], [16, 12, 256, 0], [16, 12, 20, 3], [16, 12, 20, -1]])
  assert.equal(react(...args), 255);
assert.equal(react(16, 12, 20, 0), 1);
assert.equal(react(16, 0, 20, 0), 0);
assert.equal(react(16, 12, 18, 0), 0);

function verify(path, delay) {
  const presses = [[224 + delay, button, 1], [513 + delay, button, 0]];
  const count = 515 + delay;
  const args = presses.flatMap(([edge, , value]) => ['--set', String(edge), 'button', String(value)]);
  const reference = execFileSync(cli, ['trace', board, '--rom', path, '--edges', String(count),
    '--framebuffer', 'screen', '16', '16', ...args]);
  const { edges } = wire.readTrace(reference);
  const replay = runner.runButtonScenario(script, direct, readFileSync(path), locations, (edge, before, after) => {
    assert.deepEqual([...before], edges[edge].before, 'before edge ' + edge);
    assert.deepEqual([...after], edges[edge].after, 'after edge ' + edge);
  });
  assert.deepEqual(replay, { inputs: presses, edges: count });
  return reference;
}

const temp = mkdtempSync(join(root, 'test-'));
try {
  assert.deepEqual(verify(image, 0), bytes);
  verify('samples/handheld/rocket.rom', 0);
  // Detour through an unused pair of cartridge bytes just before polling.
  // This adds one CPU instruction without changing the scenario.
  const delayed = join(temp, 'delayed.rom');
  const detour = Buffer.from(rom);
  detour[13] = 74;
  detour.set([9, 16], 74);
  writeFileSync(delayed, detour);
  verify(delayed, 1);
  assert.throws(() => runner.runButtonScenario(script, direct, Buffer.alloc(256), locations), /did not finish/);

  // Compile an invalid request against the unchanged interface and host.
  const build = join(temp, 'build.omg');
  for (const target of ['browser', 'verify']) {
    const recipe = readFileSync(join(root, target, 'build.omg'), 'utf8')
      .replace('use button.omg;', 'use rejected.omg;')
      .replaceAll('|button|::InvertPicture', '|rejected|::ReleaseFirst');
    assert.match(recipe, /ReleaseFirst/);
    writeFileSync(build, recipe);
    copyFileSync('samples/handheld/scenario/rejected.omg', join(temp, 'rejected.omg'));
    copyFileSync(join(root, target, 'control.omg'), join(temp, 'control.omg'));
    if (target === 'browser') {
      const out = join(temp, 'out');
      execFileSync(omega, ['build', '--target', 'wasm32_freestanding', '--build-dir', out, build]);
      const rejected = readFileSync(join(out, 'button.wasm'));
      writeFileSync(join(root, 'rejected.wasm'), rejected);
      assert.throws(() => runner.runButtonScenario(rejected, direct, rom, locations, () => assert.fail('board advanced')),
        /handheld\/board\.fab:4 Rejected button command before edge 0 at PC 0/);
    } else {
      for (const file of ['handheld.omg', 'verify.omg', 'bindings.omg', 'addresses.omg'])
        copyFileSync(join(root, target, file), join(temp, file));
      execFileSync(omega, ['--emit-psi', join(root, 'rejected.psi'), '--target', 'linux_x86_64', build]);
    }
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
console.log('Handheld button scenario passed two images, delayed firmware, timeout and invalid command checks.');
