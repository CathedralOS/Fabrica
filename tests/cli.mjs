// Run with Node.js 18+ from the repository root. No npm packages needed.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const binary = process.argv[2] || 'build/omega-program';
const dir = mkdtempSync(join(tmpdir(), 'fabrica-'));
const board = 'samples/cartridge_boot/board.fab';
const rom = 'samples/cartridge_boot/program.rom';
const counter = 'samples/counter/counter.fab';
const viewer = 'source/distribution/viewer/index.html';
const args = ['--edges', 30, '--rom', rom, '--set', 0, 'controls_reset', 1,
  '--set', 1, 'controls_reset', 0, '--set', 0, 'controls_enable', 1, '--panel', 'lcd_pixels', 4, 2];
const press = ['--set', 6, 'controls_button', 1];

function invoke(expected, ...argv) {
  const {status, error, stdout, stderr} = spawnSync(binary, argv.map(String));
  if (error) throw error;
  assert.equal(status, expected, argv.join(' ') + '\n' + stderr);
  if (expected) {
    assert.equal(stdout.length, 0);
    assert.match(stderr.toString(), /^fabrica: .+/);
  } else assert.equal(stderr.length, 0);
  return stdout;
}
const run = (...argv) => invoke(0, ...argv);
const reject = (...argv) => invoke(1, ...argv);
const trace = (...argv) => JSON.parse(run('trace', ...argv));
const file = (name, data) => {
  const path = join(dir, name);
  writeFileSync(path, data);
  return path;
};

function compareWasm(source, ...options) {
  const html = run('trace', source, ...options, '--viewer', viewer).toString();
  const data = id => JSON.parse(html.split('id="' + id + '">')[1].split('</script>')[0]);
  const reference = trace(source, ...options);
  assert.deepEqual(data('trace'), reference);
  const {wasm, media, inputs} = data('engine');
  assert.deepEqual(Buffer.from(wasm), run('wasm', source));
  const {memory, init, step} = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(wasm))).exports;
  new Uint8Array(memory.buffer, 2048).set(media);
  const values = new Uint32Array(memory.buffer);
  // A fresh replay also has to clear input drives from the previous run.
  for (let replay = 0; replay < 2; ++replay) {
    init();
    for (const edge of reference.edges) {
      for (const [tick, index, value] of inputs) if (edge.edge === tick) values[index] = value;
      step();
      for (const [phase, base] of [['before', 256], ['after', 0]]) {
        edge[phase].forEach((v, i) => assert.equal(values[base+i], v,
          [source, edge.edge, phase, reference.nodes[i].name].join(' ')));
      }
    }
  }
}

try {
  assert.equal(run('check', board).toString(), 'ok\n');
  const bytes = run('build', board);
  const saved = file('board.fabc', bytes);
  assert.deepEqual(run('build', saved), bytes);
  for (const backend of ['omega', 'verilog', 'wasm']) {
    const output = run(backend, saved);
    assert(output.length);
    assert.deepEqual(output, run(backend, board));
  }
  const sample = trace(board, ...args, ...press);
  assert.deepEqual(trace(saved, ...press, ...args), sample);
  const index = name => sample.nodes.findIndex(node => node.name === name);
  const pixels = index('lcd_pixels');
  assert.equal(sample.panel.signal, pixels);
  assert.equal(sample.edges.length, 30);
  const pulses = name => sample.edges.filter(e => e.before[index(name)]).map(e => e.edge);
  assert.deepEqual(pulses('display_accept'), [3, 12, 21]);
  assert.deepEqual(pulses('cpu_stall').slice(0, 5), [7, 8, 9, 10, 11]);
  for (const {edge, after} of sample.edges)
    assert.equal(after[pixels], edge < 11 ? 0 : edge < 20 ? 0xa5 : 0x5a);
  const released = trace(board, ...args, ...press, '--set', 6, 'controls_button', 0);
  assert.equal(released.edges[20].after[pixels], 0xa5);
  const blank = trace(board, ...args, ...press, '--set', 0, 'controls_enable', 0);
  for (const e of blank.edges) {
    assert.equal(e.after[pixels], 0);
    assert.deepEqual(pulses('display_accept').includes(e.edge), !!e.before[index('display_accept')]);
  }
  const replacement = readFileSync(rom);
  replacement[1] = 0x0f;
  const swap = trace(board, ...args.map(a => a === rom ? file('swap.rom', replacement) : a), ...press);
  assert.equal(swap.edges[11].after[pixels], 15);
  assert.equal(swap.edges[20].after[pixels], 240);
  assert.equal(trace(counter).edges[15].after[1], 0);

  compareWasm(saved, ...args, ...press);
  compareWasm(counter, '--set', 10, 'reset', 1, '--set', 11, 'reset', 0);
  const ramp = file('ramp.rom', Uint8Array.from({length: 256}, (_, i) => i));
  const shifts = [0, 1, 2, 3, 4, 31, 32, 33, 2**31, 2**32-1];
  compareWasm('tests/rtl/operators.fab', '--rom', ramp, '--set', 0, 'small', 7,
    '--set', 1, 'address', 255, ...shifts.flatMap((n, i) => ['--set', i, 'module', n]));
  const wide = Array.from({length: 255}, (_,i) => 'n'+i+' 32 shl x x');
  compareWasm(file('limit.fab', ['x 32 input', ...wide].join('\n')), '--set', 0, 'x', 8, '--edges', 2);

  reject('check', file('cycle.fab', 'a 1 buf a'));
  reject('check', file('truncated.fabc', bytes.subarray(0, -1)));
  reject('check', file('overflow.fab', 'x 1 input\n#' + ' '.repeat(65536)));
  reject('trace', board);
  reject('trace', board, '--rom', saved);
  reject('trace', counter, '--set', 0, 'count', 1);
  reject('trace', counter, '--set', 0, 'reset', 2);
  reject('trace', counter, '--set', 1, 'reset', 1, '--edges', 1);
  reject('trace', counter, '--panel', 'count', 4, 2);
  reject('trace', counter, '--viewer', counter);
  for (const value of [0, -1, '2z', 10001, 4294967296]) reject('trace', counter, '--edges', value);
  console.log('Passed CLI, cartridge timing, binary round trip and WebAssembly replay checks.');
} finally {
  rmSync(dir, {recursive: true, force: true});
}
