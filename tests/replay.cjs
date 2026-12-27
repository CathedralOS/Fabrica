const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { readInspectionCatalog } = require('../source/distribution/inspector/catalog.js');
const { readProperties } = require('../source/distribution/inspector/properties.js');
const { createFlashlightSession } = require('../samples/flashlight/replay.js');

const root = process.argv[2] || 'build/flashlight';
const { properties } = readInspectionCatalog(readFileSync(join(root, 'components.fic')));
const load = (file) => new WebAssembly.Instance(new WebAssembly.Module(readFileSync(join(root, file)))).exports;
function session(read = readProperties) {
  return createFlashlightSession(load('browser/out/flashlight.wasm'), load('direct.wasm'), properties, read);
}

function native(bytes, status = 0, args = []) {
  const result = spawnSync(join(root, 'replay/out/omega-program'), args, { input: bytes });
  if (result.error) throw result.error;
  assert.equal(result.status, status, result.stderr.toString());
  assert.equal((status ? result.stdout : result.stderr).length, 0);
  return (status ? result.stderr : result.stdout).toString();
}

const run = session();
assert.throws(() => run.recording(), /No recorded steps/);
run.restart();
run.step();
run.step();
run.seek(1);
const blink = run.recording();
const header = [70, 76, 82, 49, 0];
assert.deepEqual(blink, Uint8Array.of(...header, 0, 1, 1, 1, 2, 0, 3, 9,
  21, 33, 29, 21, 33, 30, 21, 33, 19));
assert.equal(native(blink), 'Verified 3 steps. Selected step 2, observation 30.\n');
const explain = (bytes) => native(bytes, 0, ['--explain']);
assert.match(explain(blink), /LED on.*Step 2.*Slot 1 Hold.*Pin high[.]\nIncoming pin from Step 1.*Slot 0 Set/);
// Invalid arguments exit before reading stdin. Sending a recording here
// races the child's exit and can make spawnSync report EPIPE.
assert.match(native(undefined, 3, ['--explain', 'extra']), /Usage/);
assert.match(native(undefined, 3, ['--invalid']), /Usage/);
const held = run.explainLed();
assert.ok(Object.isFrozen(held) && Object.isFrozen(held.cause) && Object.isFrozen(held.prior));
assert.equal(held.lit, true);
assert.equal(held.cause.action, 'Hold');
assert.equal(held.cause.slot, 1);
assert.equal(held.prior.tick, 1);
assert.equal(held.prior.action, 'Set');
assert.equal(held.prior.pin, held.cause.before);
assert.equal(run.explainLed(3).cause.action, 'Clear');
assert.equal(run.explainLed(3).prior, null);
assert.equal(run.explainLed(4), undefined);
assert.equal(run.explainLed(1.5), undefined);
assert.equal(run.explainLed(0), undefined);
assert.deepEqual(run.recording(), blink);
const original = run.current;
function reject(input, status = 1) {
  assert.throws(() => run.restore(input), /Invalid replay/);
  assert.equal(run.current, original);
  assert.deepEqual(run.recording(), blink);
  return native(input, status);
}
for (let i = 0; i < blink.length; i++) reject(blink.slice(0, i));
for (const [pos, value] of [
  [0, 42], [4, 1], [5, 2], [6, 0], [7, 2], [8, 3], [9, 1], [10, 1], [11, 2], [12, 8],
  [13, 3], [13, 12], [13, 32], [19, 64],
]) reject(blink.map((n, i) => i === pos ? value : n));
reject(Uint8Array.of(...blink, 0));
reject(Uint8Array.of(...blink.slice(0, 6), 129, 0, ...blink.slice(7)));
reject(Uint8Array.of(...blink.slice(0, 6), 255, 255, 255, 255, 15, ...blink.slice(7)));
reject(Uint8Array.of(...blink.slice(0, 6), 128, 128, 128, 128, 16, ...blink.slice(7)));
const corrupt = blink.slice();
corrupt[21] ^= 1;
assert.equal(reject(corrupt, 2), 'Observation mismatch at step 3.\n');
assert.equal(native(corrupt, 2, ['--explain']), 'Observation mismatch at step 3.\n');
corrupt[15] ^= 1;
assert.equal(reject(corrupt, 2), 'Observation mismatch at step 1.\n');

// The next live step must use the selected register contents, even after
// a failed import ran both compilers to the end of a different history.
run.step({ cellA: 0 });
assert.equal(run.current.word, 160);
run.step({ cellA: 2 });
run.step({ cellA: 1 });
run.replace(12);
run.step();
const other = session();
other.restore(run.recording());
assert.deepEqual(other.current, run.current);
assert.equal(other.current.inputs.image, 12);
assert.equal(other.current.values.led.lit, 1);
assert.match(native(other.recording()), /Selected step 8, observation 30/);

// Drop a prefix whose last pin was high and PC was nonzero. Omitting either
// register makes the first retained Hold observation fail.
run.restart();
for (let i = 0; i < 4096; i++) run.step();
assert.equal(run.length, 4096);
assert.equal(run.current.tick, 4097);
const full = run.recording();
other.restore(full);
assert.deepEqual(other.recording(), full);
other.seek(0);
assert.equal(other.explainLed(1), undefined);
assert.deepEqual(other.explainLed().prior, { action: 'Checkpoint', pin: 1, tick: null });
assert.match(explain(other.recording()), /Checkpoint.*Earlier steps unavailable.*Pin high/);
assert.equal(other.current.retained, 5);
assert.equal(other.current.word, 30);
assert.equal(other.current.tick, 2);
assert.match(native(full), /Verified 4096 steps. Selected step 4097, observation 29/);
const max = Uint8Array.of(...header, 0, 128, 224, 255, 255, 15, ...full.slice(7));
assert.equal(max.length, 12307);
other.restore(max);
assert.equal(other.current.tick, 0xffffffff);
assert.match(native(max), /Selected step 4294967295/);
assert.throws(() => other.step(), RangeError);
assert.deepEqual(other.recording(), max);
assert.equal(native(Uint8Array.of(...max, 0), 1), 'Invalid flashlight replay.\n');
other.seek(4094);
assert.throws(() => other.replace(44), RangeError);
assert.equal(other.length, 4096);
assert.equal(other.current.tick, 0xfffffffe);
other.restart();
assert.equal(other.length, 1);
assert.match(native(other.recording()), /Verified 1 step\./);
assert.throws(() => other.step({ image: 256 }));
assert.throws(() => other.step({ cellB: -1 }));
assert.equal(other.length, 1);

// Every blocking input contributes. No slot executes while reset is asserted.
const power = session();
power.restart();
power.step({ switchOn: false, cellA: 0, cellB: 2 });
const fault = power.explainLed();
assert.equal(fault.lit, false);
assert.equal(fault.cause.action, 'Reset');
assert.equal(fault.cause.slot, null);
assert.equal(fault.prior, null);
assert.ok(Object.isFrozen(fault.cause.blockers) && fault.cause.blockers.every(Object.isFrozen));
assert.deepEqual(fault.cause.blockers, [
  { owner: 'switch', key: 'closed', reason: 'open' },
  { owner: 'cellA', key: 'position', reason: 'removed' },
  { owner: 'cellB', key: 'position', reason: 'reversed' },
]);
assert.match(explain(power.recording()), /Reset.*Switch open.*Rear cell removed.*Front cell reversed/);
power.step({ switchOn: true, cellA: 1, cellB: 1, image: 0 });
power.step();
assert.deepEqual(power.explainLed().prior, fault.cause);
assert.match(explain(power.recording()), /Incoming pin from Step 2.*Reset/);

// A Toggle consumes an earlier value, while Set replaces it even if the
// value stays high. A fork must not point at a discarded writer.
power.step({ image: 255 });
assert.equal(power.explainLed().prior.tick, 2);
power.step();
assert.equal(power.explainLed().prior.tick, 5);
assert.equal(power.explainLed().cause.before, 1);
assert.equal(power.explainLed().cause.pin, 0);
assert.match(explain(power.recording()), /Step 6.*Toggle.*Pin low[.]\nIncoming pin from Step 5.*Toggle.*Pin high/);
power.seek(4);
power.step({ image: 85 });
power.step({ image: 0 });
assert.equal(power.explainLed().prior.action, 'Set');
assert.equal(power.explainLed().prior.tick, 6);
assert.equal(power.explainLed(6).prior, null);
assert.match(explain(power.recording()), /Incoming pin from Step 6.*Set/);
const boot = session();
boot.step({ cellA: 1, cellB: 1, switchOn: true, image: 0 });
assert.deepEqual(boot.explainLed().prior, { tick: null, action: 'Initial', pin: 0 });
assert.match(explain(boot.recording()), /Initial state.*Pin low/);

const wrong = session((fields, query) => readProperties(fields, (id) => id === 14 ? 1 : query(id)));
assert.throws(() => wrong.restore(blink), /Property mismatch/);
assert.equal(wrong.length, 0);
console.log('Native and dual-Wasm flashlight replay, forks, corrupt records and retained windows passed.');
