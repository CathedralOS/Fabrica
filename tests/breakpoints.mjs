// A stopped trace must have exactly the same bytes as a fixed-length
// recording of its prefix, including the edge that met the condition.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {readTrace, readEngine, embedded} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const counter = 'samples/counter/counter.fab';
const template = 'source/distribution/viewer/index.html';
function run(args, ok = true) {
  const result = spawnSync(cli, args.map(String), {maxBuffer: 8 * 1024 * 1024});
  if (result.error) throw result.error;
  assert.equal(result.status, ok ? 0 : 1, args.join(' ') + '\n' + result.stderr);
  if (ok) assert.equal(result.stderr.length, 0);
  else {
    assert.equal(result.stdout.length, 0);
    assert.match(result.stderr.toString(), /^fabrica: /);
  }
  return result.stdout;
}
const trace = (...options) => run(['trace', ...options]);
const drives = events => events.flatMap(event => ['--set', ...event]);

for (const [condition, count, options = []] of [
  ['count before eq 0', 1], ['count after eq 1', 1],
  ['count before eq 4', 5], ['count after eq 4', 4],
  ['count before change', 2], ['count after change', 2],
  ['reset before rise', 6, ['--set', 5, 'reset', 1]],
  ['reset after fall', 9, ['--set', 0, 'reset', 1, '--set', 8, 'reset', 0]],
  ['reset after rise', 32, ['--set', 0, 'reset', 1]],
  ['count before eq 4', 3, ['--edges', 3]],
  ['count before eq 4', 5, ['--edges', 5]],
  ['reset before change', 10000, ['--edges', 10000, '--set', 9999, 'reset', 1]],
  ['reset after change', 10000, ['--edges', 10000]]
]) {
  const bytes = trace(counter, '--until', ...condition.split(' '), ...options);
  const fixed = options[0] === '--edges' ? options.slice(2) : options;
  assert.deepEqual(bytes, trace(counter, '--edges', count, ...fixed), condition);
}

for (const args of [
  '', 'count', 'count before', 'count after eq', 'count after eq 16',
  'count after eq 0x1', 'count before eq -1', 'count before eq 4294967296',
  'count before rise', 'count after fall', 'missing before change',
  'reset during rise', 'reset before rises', 'reset after fall 0',
  'count after change --until reset before eq 1',
  'count before eq 0 --set 32 reset 1', 'count before eq 0 --set 27 reset 2'
]) run(['trace', counter, '--until', ...(args ? args.split(' ') : [])], false);

// Filter future drives by edge, retaining their original order and ties.
const events = [[28, 'reset', 1], [2, 'reset', 1], [6, 'reset', 1], [0, 'reset', 0], [2, 'reset', 0]];
const viewer = [counter, '--viewer', template, '--panel', 'count', 4, 1];
const html = trace(...viewer, ...drives(events), '--until', 'count', 'after', 'eq', 3);
assert.deepEqual(html, trace(...viewer, '--edges', 3, ...drives(events.filter(([edge]) => edge < 3))));
assert.deepEqual(readEngine(embedded(html, 'engine')).inputs, [[2, 0, 1], [0, 0, 0], [2, 0, 0]]);

// All optional flags must still leave room for 256 drives.
const all = Array.from({length: 256}, (_, i) => [0, 'button', i % 2]);
const full = ['samples/handheld/board.fab', '--rom', 'samples/handheld/program.rom',
  '--viewer', template, '--framebuffer', 'screen', 16, 16, '--edges', 2,
  ...drives(all), '--until', 'button', 'before', 'eq', 1];
const one = trace(...full);
assert.equal(readTrace(embedded(one, 'trace')).edges.length, 1);
assert.equal(readEngine(embedded(one, 'engine')).inputs.length, all.length);
run(['trace', ...full, '--set', 0, 'button', 0], false);

const dir = mkdtempSync(join(tmpdir(), 'fabrica-stop-'));
try {
  const source = join(dir, 'bus.fab');
  writeFileSync(source, 'input 32 input\noutput 32 reg 0 input\n');
  const wide = trace(source, '--until', 'output', 'before', 'eq', 4294967295, '--set', 1, 'input', 4294967295);
  assert.equal(readTrace(wide).edges.length, 3);

  // Exercise qualified names, FAB3 indices and the two sides of an edge.
  const sprites = 'samples/sprites/board.fab';
  const saved = join(dir, 'sprites.fabc');
  writeFileSync(saved, run(['build', sprites]));
  const options = ['--rom', 'samples/sprites/program.rom', '--set', 256, 'right', 1,
    '--set', 768, 'right', 0, '--framebuffer', 'screen', 64, 32];
  for (const [signal, phase, condition, edge] of [
    ['collision', 'before', 'rise', 890], ['mix.collision', 'after', 'rise', 889],
    ['hit', 'after', 'rise', 1023], ['io.page', 'after', 'change', 1057],
    ['hit', 'after', 'fall', 1279]
  ]) {
    const actual = trace(saved, ...options, '--edges', 1536, '--until', signal, phase, condition);
    assert.deepEqual(actual, trace(sprites, ...options, '--edges', edge + 1));
  }
} finally {
  rmSync(dir, {recursive: true, force: true});
}
console.log('Passed breakpoint timing, limits, diagnostics, saved circuits and filtered viewer drives.');
