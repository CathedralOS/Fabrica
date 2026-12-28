// Substitute a second provider without changing the consumer or its interface.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {checkComponent} from './scenario-component.mjs';

const [omega, root] = process.argv.slice(2);
const stage = mkdtempSync(join(root, 'binding-'));
const build = join(stage, 'build.omg');
const provider = join(stage, 'disabled.omg');
const wasm = 'wasm32_freestanding';

function selectDisabled(consumer, files) {
  const recipe = readFileSync(join(root, consumer, 'build.omg'), 'utf8')
    .replace('use scenario.omg;', 'use disabled.omg;')
    .replaceAll('|scenario|::ResetAtThreshold', '|disabled|::Disabled');
  assert.match(recipe, /\|disabled\|::Disabled/);
  writeFileSync(build, recipe);
  for (const file of files) copyFileSync(join(root, consumer, file), join(stage, file));
}

function compile(target, ...args) {
  const result = spawnSync(omega, [...args, '--target', target, build], {encoding: 'utf8', timeout: 60_000});
  if (result.error) throw result.error;
  assert.equal(result.signal, null, result.stderr);
  return result;
}

try {
  const verifier = join(root, 'verify/check.psi');
  const parameters = ['Observation', 'Settings'];
  checkComponent(omega, join(root, 'component.psi'), verifier, 'ResetAtThreshold', 'request_reset', parameters);
  copyFileSync('samples/counter/scenario/disabled.omg', provider);
  selectDisabled('component', []);
  const replacement = join(root, 'disabled-component.psi');
  const supplier = compile('linux_x86_64', '--emit-psi', replacement);
  assert.equal(supplier.status, 0, supplier.stderr);
  checkComponent(omega, replacement, verifier, 'Disabled', 'request_reset', parameters);

  // The verifier expects a pulse at edge 8. This valid alternative should
  // compile and then trap in the embedded host at that edge.
  selectDisabled('verify', ['verify.omg', 'counter.omg']);
  const saved = compile('linux_x86_64', '--emit-psi', join(root, 'disabled.psi'));
  assert.equal(saved.status, 0, saved.stderr);

  selectDisabled('scenario', ['browser.omg']);
  const output = join(stage, 'out');
  const accepted = compile(wasm, 'build', '--build-dir', output);
  assert.equal(accepted.status, 0, accepted.stderr);
  const module = new WebAssembly.Module(readFileSync(join(output, 'scenario.wasm')));
  assert.deepEqual(WebAssembly.Module.imports(module), []);
  const {react} = new WebAssembly.Instance(module).exports;
  assert.equal(react(8, 1, 8), 0);
  assert.equal(react(16, 1, 8), 255);

  // Identical fields and widths still do not satisfy a different nominal result.
  const source = readFileSync(provider, 'utf8')
    .replace('Disabled satisfies', 'data Other [copy] { reset: bool8; }\nDisabled satisfies')
    .replaceAll('|api|::Command', 'Other');
  writeFileSync(provider, source);
  const refused = compile(wasm, '--check');
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /conformance member signature differs from its requirement/);
  console.log('Counter accepted an alternate provider and rejected a lookalike result type.');
} finally {
  rmSync(stage, {recursive: true, force: true});
}
