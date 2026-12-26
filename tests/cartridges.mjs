// Check the standalone drawing-to-ROM tool independently of the CPU.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';

const binary = process.argv[2] || 'build/cartridges/omega-program';
function assemble(input, status = 0) {
  const result = spawnSync(binary, [], {input});
  assert.ifError(result.error);
  assert.equal(result.status, status, result.stderr.toString());
  assert.equal(result.stdout.length, status ? 0 : 256);
  if (status) assert.match(result.stderr.toString(), /16 rows/);
  else assert.equal(result.stderr.length, 0);
  return result.stdout;
}

for (const [picture, rom] of [['heart', 'program'], ['rocket', 'rocket']]) {
  const image = readFileSync('samples/handheld/'+picture+'.txt', 'utf8').trimEnd();
  const expected = readFileSync('samples/handheld/'+rom+'.rom');
  for (const source of [image, image+'\n', (image+'\n').replaceAll('\n', '\r\n')]) {
    assert.deepEqual(assemble(source), expected);
  }
}

const diagonal = Array.from({length: 16}, (_, row) => '.'.repeat(row)+'#'+'.'.repeat(15-row)).join('\n');
const bytes = assemble(diagonal);
for (let row = 0; row < 16; ++row) assert.equal(bytes.readUInt16BE(42 + 2*row), 0x8000 >> row);
assert.deepEqual(bytes.subarray(74), Buffer.alloc(182));

for (const bad of ['', diagonal.slice(1), diagonal.slice(0, -1), diagonal+'\r', diagonal+'\n\n',
  diagonal+'.', diagonal.replace('#', '1'), diagonal.replace('\n', '\r'), diagonal.replace('\n', '\r\r\n')]) {
  assemble(bad, 1);
}
console.log('Passed cartridge generation, pixel ordering and malformed drawing checks.');
