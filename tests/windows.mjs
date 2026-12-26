// Compare retained windows byte for byte with fixed, absolute trace ranges.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readTrace} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const counter = 'samples/counter/counter.fab';
const viewer = 'source/distribution/viewer/index.html';
function trace(args, ok = true) {
  const result = spawnSync(cli, ['trace', ...args.map(String)], {
    maxBuffer: 8 * 1024 * 1024, timeout: 30000
  });
  if (result.error) throw result.error;
  assert.equal(result.status, ok ? 0 : 1, args.join(' ') + '\n' + result.stderr);
  if (ok) assert.equal(result.stderr.length, 0);
  else {
    assert.equal(result.stdout.length, 0);
    assert.match(result.stderr.toString(), /^fabrica: /);
  }
  return result.stdout;
}

function window(board, options, first, end) {
  const actual = trace([...board, ...options]);
  assert.deepEqual(actual, trace([...board, '--from', first, '--edges', end]));
  const capture = readTrace(actual);
  assert.equal(capture.previous?.edge, first ? first - 1 : undefined);
  assert.equal(capture.edges.length, end - first);
  assert.equal(capture.edges[0].edge, first);
  assert.equal(capture.edges.at(-1).edge, end - 1);
  return capture;
}

// The span, not the absolute end, controls the 10,000-sample limit.
assert.deepEqual(trace([counter, '--last', 10000]), trace([counter]));
window([counter], ['--last', 1], 31, 32);
window([counter], ['--last', 10000, '--edges', 10001], 1, 10001);
window([counter], ['--edges', 13001, '--last', 7], 12994, 13001);
window([counter], ['--from', 26, '--last', 20], 26, 32);

// The matching edge occupies the last history slot. Clip the history
// against --from and any extra samples against the original end.
window([counter], ['--from', 4, '--last', 3, '--until', 'count', 'after', 'eq', 3], 16, 19);
window([counter], ['--from', 4, '--last', 3, '--after', 5, '--edges', 20,
  '--until', 'count', 'after', 'eq', 3], 16, 20);
window([counter], ['--after', 6, '--until', 'count', 'before', 'change',
  '--last', 5, '--from', 8], 8, 15);
window([counter], ['--until', 'count', 'after', 'eq', 1, '--after', 2, '--last', 5], 0, 3);
window([counter], ['--last', 2, '--after', 3, '--until', 'count', 'after', 'eq', 0,
  '--edges', 16], 14, 16);
window([counter], ['--edges', 10004, '--last', 1, '--after', 9999, '--from', 3,
  '--until', 'count', 'before', 'eq', 4], 4, 10004);

// A hit exactly 20 history lengths from the start keeps 511 older edges
// from the preceding block, plus the match and both trailing samples.
window([counter, '--set', 10245, 'reset', 1], ['--from', 5, '--edges', 16384,
  '--last', 512, '--until', 'reset', 'before', 'rise', '--after', 2], 9734, 10248);

// With no match, retain only --last samples at the end of the budget.
window([counter], ['--last', 4, '--edges', 12500, '--after', 10,
  '--until', 'reset', 'before', 'rise'], 12496, 12500);

// A trigger at edge zero lets us check the full unsigned range quickly.
const max = 4294967295;
assert.deepEqual(trace([counter, '--edges', max, '--set', max - 1, 'reset', 1,
  '--last', 1, '--until', 'count', 'before', 'eq', 0, '--after', 2]),
  trace([counter, '--edges', 3]));

// Skip an earlier fall and preserve insertion order among drives on the
// trigger edge. A later drive must still apply in the post-trigger sample.
const drives = [counter, '--set', 12102, 'reset', 1, '--set', 12100, 'reset', 1,
  '--set', 11000, 'reset', 1, '--set', 12100, 'reset', 0,
  '--set', 3, 'reset', 0, '--set', 2, 'reset', 1];
const late = window(drives, ['--from', 4, '--edges', 13000, '--last', 5,
  '--until', 'reset', 'after', 'fall', '--after', 3], 12096, 12104);
const reset = late.nodes.findIndex(n => n.name === 'reset');
assert.deepEqual(late.edges.map(e => e.after[reset]), [1, 1, 1, 1, 0, 0, 1, 1]);

// Snapshot both banks just before the retained match. The predecessor
// reads the old value while writing the byte that triggers the match.
const ram = ['samples/ram/board.fab', '--framebuffer', 'memory_b', 16, 8,
  '--set', 0, 'bus_enable', 1, '--set', 0, 'bus_write', 15, '--set', 0, 'bus_read', 15,
  '--set', 0, 'bus_data', 17, '--set', 1, 'bus_bank', 1, '--set', 12, 'bus_data', 201,
  '--set', 13, 'bus_data', 99, '--set', 14, 'bus_enable', 0];
const banks = window(ram, ['--last', 1, '--until', 'memory_b', 'after', 'eq', 201,
  '--after', 2], 13, 16);
assert.equal(banks.words[15], 17);
assert.equal(banks.words[31], 201);
assert.equal(banks.previous.after[banks.panel.signal], 17);
assert.deepEqual(banks.edges.map(e => e.after[banks.panel.signal]), [201, 99, 99]);

// Exercise all compatible flags in the same command as 256 drives.
const cart = ['samples/handheld/board.fab', '--rom', 'samples/handheld/program.rom',
  '--framebuffer', 'screen', 16, 16,
  ...Array.from({length: 256}, (_, i) => ['--set', 2, 'button', i % 2]).flat()];
const flags = ['--from', 1, '--edges', 16, '--last', 1, '--until', 'button', 'after', 'rise', '--after', 1];
window(cart, flags, 2, 4);
trace([...cart, ...flags, '--set', 0, 'button', 0], false);

const hit = ['--until', 'count', 'before', 'eq', 0];
for (const args of [
  ['--last'], ['--last', 0], ['--last', -1], ['--last', '2x'], ['--last', 10001],
  ['--last', 1, '--last', 2], ['--viewer', viewer, '--last', 1],
  ['--last', 1, '--after', 1], ['--after', 1, ...hit],
  ['--last', 10000, '--after', 1, ...hit], ['--after', 9999, '--last', 2, ...hit],
  ['--last', 2, '--after', 1, ...hit, '--after', 1],
  ['--edges', 10001, ...hit], ['--edges', 10005, '--from', 4],
  ['--last', 1, '--edges', 0], ['--last', 1, '--edges', max + 1, ...hit],
  ['--last', 1, '--edges', max, '--from', max], ['--last', 1, '--edges', max, '--set', max, 'reset', 1, ...hit],
  ['--last', 1, '--set', 32, 'reset', 1, ...hit]
]) trace([counter, ...args], false);
for (const bad of [[], [0], [-1], [10000], ['3x'], [max + 1]]) {
  trace([counter, ...hit, '--last', 1, '--after', ...bad], false);
}
console.log('Passed long trace windows, trigger boundaries, absolute drives, RAM snapshots and argument limits.');
