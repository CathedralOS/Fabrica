const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const {
  readComponentCatalog: read,
  readInspectionCatalog: inspect,
} = require('../source/distribution/inspector/catalog.js');

const bytes = readFileSync(process.argv[2]);
const parts = read(bytes);
const catalog = inspect(bytes);
assert.deepEqual(catalog.components, parts);
assert.ok(
  Object.isFrozen(catalog) &&
    Object.isFrozen(catalog.components) &&
    catalog.components.every(Object.isFrozen),
);
assert.ok(Object.isFrozen(catalog.properties) && catalog.properties.every(Object.isFrozen));
assert.equal(parts.length, 12);
assert.ok(Object.isFrozen(parts) && parts.every(Object.isFrozen));
assert.deepEqual(
  parts.filter((part) => part.kind === 'cell'),
  [
    { id: 'cellA', parent: 'supply', kind: 'cell', label: 'Rear cell' },
    { id: 'cellB', parent: 'supply', kind: 'cell', label: 'Front cell' },
  ],
);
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
assert.deepEqual(inspect(Buffer.from([...header, 1, ...row])).properties, []);

// Two owners may share the same key. Include both endpoints of each scalar range.
const fic2 = (...tail) => Buffer.from([...Buffer.from('FIC2'), 2, ...row, ...child, ...tail]);
const property = [17, 0, 0, 1, 97, 1, 1, 107, 2, 1, 103, 3, 1, 108, 4, 0, 5, 1];
const max = [21, ...property.slice(1, 15), 255, 255, 255, 255, 15, 5, 31];
const valid = fic2(2, ...property, ...max.with(4, 100));
const full = inspect(valid);
assert.deepEqual(full.components, decode(2, ...row, ...child));
assert.deepEqual(read(valid), full.components);
assert.deepEqual(full.properties, [
  { owner: 'a', key: 'k', group: 'g', label: 'l', selector: 0, bits: 1 },
  { owner: 'd', key: 'k', group: 'g', label: 'l', selector: 0xffffffff, bits: 31 },
]);
assert.ok(Object.isFrozen(full.properties) && full.properties.every(Object.isFrozen));
assert.deepEqual(inspect(fic2(0)).properties, []);
for (let end = 0; end < valid.length; end++) assert.throws(() => inspect(valid.subarray(0, end)));

// A 96-byte UTF-8 label is valid even if the character count is smaller.
const wide = [...Buffer.from('µ'.repeat(48))];
const label = (bytes) => [
  16 + bytes.length,
  ...property.slice(1, 12),
  bytes.length,
  ...bytes,
  ...property.slice(14),
];
assert.equal(inspect(fic2(1, ...label(wide))).properties[0].label, 'µ'.repeat(48));
// The longest property frame (401 bytes) needs a two-byte length prefix.
const text = (tag) => [tag, 96, ...wide];
const wideRoot = [169, 2, 0, ...text(0), 1, 0, ...text(2), ...text(3)];
const wideProperty = [145, 3, 0, ...text(0), ...text(1), ...text(2), ...text(3), ...max.slice(14)];
const longest = Buffer.from([...Buffer.from('FIC2'), 1, ...wideRoot, 1, ...wideProperty]);
assert.equal(inspect(longest).properties[0].selector, 0xffffffff);
const reject = (frame, reason) => assert.throws(() => inspect(fic2(1, ...frame)), reason);
reject(label([...wide, 97]), /length/);
for (const size of [3, 6, 9, 12]) {
  reject(property.with(size, 0), /length/);
  reject(property.with(size + 1, 0), /NUL/);
  reject(property.with(size + 1, 255), TypeError);
}
reject(property.with(1, 1), /era/);
reject(property.with(4, 122), /owner/);
reject(property.with(14, 5), /expected field 4/);
reject(property.with(16, 4), /expected field 5/);
reject(property.with(17, 0), /bit width/);
reject(property.with(17, 32), /bit width/);
reject(max.with(19, 16), /selector/);
reject([18, ...property.slice(1, 15), 128, 0, 5, 1], /noncanonical/);
reject(property.with(0, 16), /truncated/);
reject([18, ...property.slice(1), 0], /unexpected field/);
assert.throws(() => inspect(fic2(2, ...property, ...max)), /duplicate property/);
assert.throws(() => inspect(fic2(128, 0)), /noncanonical/);
assert.throws(() => inspect(fic2(2, ...property)), /property count/);
assert.throws(() => inspect(fic2(0, 0)), /trailing/);
assert.throws(() => read(fic2(2, ...property, ...max)), /duplicate property/);
console.log('FIC1 and FIC2 hierarchy, properties, framing, truncation and immutable reads passed.');
