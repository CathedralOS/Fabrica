const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { readComponentCatalog: read } = require('../source/distribution/inspector/catalog.js');

const bytes = readFileSync(process.argv[2]);
const parts = read(bytes);
assert.equal(parts.length, 12);
assert.ok(Object.isFrozen(parts) && parts.every(Object.isFrozen));
assert.deepEqual(parts.filter((part) => part.kind === 'cell'), [
  { id: 'cellA', parent: 'supply', kind: 'cell', label: 'Rear cell' },
  { id: 'cellB', parent: 'supply', kind: 'cell', label: 'Front cell' },
]);
assert.equal(parts.find((part) => part.id === 'firmware').parent, 'controller');
for (let end = 0; end < bytes.length; end++) assert.throws(() => read(bytes.subarray(0, end)));
assert.throws(() => read(Buffer.concat([bytes, Buffer.of(0)])), /trailing/);

// Tiny, independent CompactBinary vectors include an empty root parent.
const header = [70, 73, 67, 49];
const row = [12, 0, 0, 1, 97, 1, 0, 2, 1, 98, 3, 1, 99];
const child = [13, 0, 0, 1, 100, 1, 1, 97, 2, 1, 98, 3, 1, 99];
const decode = (...body) => read(Uint8Array.from([...header, ...body]));
assert.deepEqual(decode(1, ...row), [{ id: 'a', parent: '', kind: 'b', label: 'c' }]);
assert.equal(decode(2, ...row, ...child)[1].parent, 'a');
assert.throws(() => decode(0));
assert.throws(() => decode(129, 0, ...row), /noncanonical/);
assert.throws(() => decode(1, ...row.with(1, 1)), /era/);
assert.throws(() => decode(1, ...row.with(2, 3)), /expected field/);
assert.throws(() => decode(1, ...row.with(4, 0)), /NUL/);
assert.throws(() => decode(1, ...row.with(12, 255)));
assert.throws(() => decode(1, ...row.with(0, 11)), /truncated/);
assert.throws(() => decode(1, ...row.with(0, 13), 0), /unexpected field/);
assert.throws(() => decode(1, ...child), /parent/);
assert.throws(() => decode(2, ...row, ...child.with(4, 97)), /duplicate/);
assert.throws(() => decode(2, ...row, ...child.with(7, 100)), /parent/);
assert.throws(() => decode(2, ...row, ...row.with(4, 101)), /parent/);
console.log('Component catalog hierarchy, text, framing, truncation and immutable reads passed.');
