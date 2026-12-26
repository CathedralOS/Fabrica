// Compare each segment with an independently sliced run from power-on.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {readTrace, encodeTrace, embedded} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const counter = 'samples/counter/counter.fab';
const viewer = ['--viewer', 'source/distribution/viewer/index.html'];
const playback = ['--playback', viewer[1]];
function trace(args, ok = true) {
  const result = spawnSync(cli, ['trace', ...args.map(String)], {maxBuffer: 8 * 1024 * 1024});
  if (result.error) throw result.error;
  assert.equal(result.status, ok ? 0 : 1, args.join(' ') + '\n' + result.stderr);
  if (ok) assert.equal(result.stderr.length, 0);
  else {
    assert.equal(result.stdout.length, 0);
    assert.match(result.stderr.toString(), /^fabrica: /);
  }
  return result.stdout;
}

// Reconstruct every bank from the pre-edge writes in the untrimmed trace.
function segment(args, first, end, until) {
  const full = readTrace(trace(args));
  const words = [];
  for (const {op, args: ports} of full.nodes) {
    if (op !== 'ram') continue;
    const [read, write, data, enable] = ports;
    const bank = Array(2 ** full.nodes[read].width).fill(0);
    for (const {before} of full.edges.slice(0, first)) {
      if (before[enable]) bank[before[write]] = before[data];
    }
    words.push(...bank);
  }
  const expected = {...full, previous: full.edges[first - 1], words, edges: full.edges.slice(first, end)};
  assert.equal(expected.edges.length, end - first);
  const actual = trace([...args, '--from', first, ...(until ? ['--until', ...until.split(' ')] : [])]);
  assert.deepEqual(actual, encodeTrace(expected));
  assert.deepEqual(readTrace(actual), expected);
  return expected;
}

for (const opts of [[], viewer]) {
  const args = [counter, '--until', 'count', 'after', 'eq', 3, ...opts];
  assert.deepEqual(trace([...args, '--from', 0]), trace(args));
}
for (const opts of [
  [], ['-1'], [''], ['4294967296'], ['1x'], [32], [7, '--edges', 7],
  [0, '--from', 0], [1, '--from', 2], [1, ...viewer], [2, '--edges', 3, '--set', 3, 'reset', 1]
]) trace([counter, '--from', ...opts], false);

// Absolute edges include the skipped prefix. A hit there must be ignored,
// but adjacent samples across the boundary can trigger on the first edge.
segment([counter, '--panel', 'count', 4, 1], 1, 32);
segment([counter], 31, 32);
segment([counter], 4, 5, 'count before change');
segment([counter], 4, 5, 'count after change');
segment([counter], 5, 19, 'count after eq 3');
segment([counter, '--edges', 9], 5, 9, 'count before eq 3');
segment([counter, '--edges', 10000], 9999, 10000, 'reset after rise');
const drives = [counter, '--set', 8, 'reset', 0, '--set', 2, 'reset', 1,
  '--set', 3, 'reset', 0, '--set', 5, 'reset', 0, '--set', 5, 'reset', 1];
segment(drives, 5, 6, 'reset before rise');
segment(drives, 8, 9, 'reset after fall');

// The predecessor reads the old word but the snapshot holds the write.
const banks = segment(['samples/ram/board.fab', '--edges', 6,
  '--framebuffer', 'memory_b', 16, 8, '--set', 0, 'bus_enable', 1,
  '--set', 0, 'bus_write', 15, '--set', 0, 'bus_read', 15,
  '--set', 0, 'bus_data', 37, '--set', 1, 'bus_bank', 1,
  '--set', 1, 'bus_data', 201, '--set', 2, 'bus_data', 99], 2, 3, 'memory_b after eq 201');
assert.equal(banks.words[15], 37);
assert.equal(banks.words[31], 201);
assert.equal(banks.previous.after[banks.panel.signal], 0);
assert.equal(banks.edges[0].after[banks.panel.signal], 201);

// All options, including a zero start, fit alongside the full drive log.
const events = Array.from({length: 256}, (_, i) => ['--set', 0, 'button', i % 2]).flat();
const cart = ['samples/handheld/board.fab', '--rom', 'samples/handheld/program.rom',
  '--framebuffer', 'screen', 16, 16, '--edges', 8, ...events];
segment(cart, 2, 3, 'button before eq 1');
const html = [...cart, ...viewer, '--until', 'button', 'after', 'eq', 1];
assert.deepEqual(trace([...html, '--from', 0]), trace(html));

// The embedded recording is exactly the same Wire stream without a
// companion. Exercise both complete and segmented captures.
function checkPlayback(args) {
  const page = trace([...args, ...playback]);
  assert.deepEqual(embedded(page, 'trace'), trace(args));
  assert.ok(page.includes('id="engine">null</script>'));
}
checkPlayback([counter]);
checkPlayback([...cart, '--from', 1, '--last', 1, '--until', 'button', 'after', 'eq', 1, '--after', 2]);
for (const options of [
  [...playback, ...viewer], [...viewer, ...playback], [...playback, ...playback],
  ['--playback'], ['--playback', counter]
]) trace([counter, ...options], false);

// Fill every word with a five-byte varuint, including the final address.
const dir = mkdtempSync(join(tmpdir(), 'fabrica-segment-'));
try {
  const file = join(dir, 'full.fab');
  writeFileSync(file, [
    'address 12 reg 0 next', 'one 12 const 1', 'next 12 add address one',
    'data 32 const 4294967295', 'enable 1 const 1',
    'bank 32 ram address address data enable'
  ].join('\n'));
  const full = segment([file, '--edges', 4097], 4096, 4097);
  checkPlayback([file, '--edges', 4097, '--from', 4096]);
  assert.deepEqual(full.words, Array(4096).fill(4294967295));
} finally {
  rmSync(dir, {recursive: true, force: true});
}
console.log('Passed trace segment timing, predecessor, RAM snapshot and range checks.');
