const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { readInspectionCatalog } = require('../source/distribution/inspector/catalog.js');
const { readSignalOrigins } = require('../source/distribution/inspector/origins.js');
const { flashlightLocations } = require('../samples/flashlight/locations.js');

const load = (file) => readFileSync(join(process.argv[2] || 'build/flashlight', file));
const { properties } = readInspectionCatalog(load('components.fic'));
const origins = readSignalOrigins(load('controller.fso'));
const reading = readFileSync('samples/flashlight/readings/reading.omg', 'utf8');
const locate = flashlightLocations(properties, origins, reading);
const lines = reading.split(/\r\n?|\n/);
const board = origins.files[0].source.split(/\r\n?|\n/);
const expected = [
  ['POWERED', 'power'], ['PC', 'pc'], ['PIN', 'pin'], ['LED', 'led'], ['RESET', 'reset'],
  ['MISSING'], ['REVERSED'], ['REAR'], ['FRONT'], ['CLOSED'], ['IMAGE', 'image'],
  ['SLOT_0'], ['SLOT_1'], ['SLOT_2'], ['SLOT_3'],
];
assert.equal(properties.length, 18);
for (const { owner, key, selector } of properties) {
  const site = locate(owner, key);
  const [symbol, name] = expected[selector];
  assert.ok(Object.isFrozen(site) && Object.isFrozen(site.reader));
  assert.equal(site.reader.file, 'readings/reading.omg');
  assert.ok(lines[site.reader.line - 1].trim().startsWith('selector == ' + symbol + ' ->'));
  if (!name) {
    assert.equal(site.signal, null);
    continue;
  }
  assert.ok(Object.isFrozen(site.signal));
  assert.equal(site.signal.file, 'controller.fab');
  assert.equal(site.signal.name, name);
  assert.ok(board[site.signal.line - 1].startsWith(name + ' '));
}
assert.deepEqual(locate('controller', 'pc'), locate('pcRegister', 'pc'));
assert.equal(locate('controller', 'unknown'), undefined);
assert.equal(locate('unknown', 'pc'), undefined);
const bind = (text) => flashlightLocations(properties, origins, text);
const moved = bind('// Extra line\r\n' + reading);
assert.equal(moved('controller', 'pc').reader.line, locate('controller', 'pc').reader.line + 1);
assert.throws(() => bind(reading.replace('selector == PC', 'selector == OTHER')), /Missing Omega reading/);
assert.throws(() => bind(reading + '\nselector == PC -> 0u32,'), /Ambiguous/);
assert.throws(() => bind(reading.replace('PC: u32 = 1u32', 'PC: u32 = 2u32')), /Ambiguous/);
assert.throws(() => flashlightLocations(properties, { signals: [] }, reading), /Missing controller signal/);
console.log('All flashlight property locations and missing or ambiguous sites passed.');
