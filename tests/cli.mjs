// Run with Node.js 18+ from the repository root. No npm packages needed.
import wire from './wire.cjs';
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
const trace = (...argv) => wire.readTrace(run('trace', ...argv));
const file = (name, data) => {
  const path = join(dir, name);
  writeFileSync(path, data);
  return path;
};

function compareWasm(source, ...options) {
  const html = run('trace', source, ...options, '--viewer', viewer).toString();
  const bytes = run('trace', source, ...options);
  const reference = wire.readTrace(bytes);
  assert.deepEqual(wire.embedded(html, 'trace'), bytes);
  assert.deepEqual(wire.encodeTrace(reference), bytes);
  const payload = wire.embedded(html, 'engine');
  const engine = wire.readEngine(payload);
  assert.deepEqual(wire.encodeEngine(engine), payload);
  const {wasm, media, inputs} = engine;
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
  // Two independently clock-enabled timers use the same nested prescaler.
  const timers = 'samples/dual_timer/board.fab';
  const ticks = ['--edges', 26, '--set', 0, 'left_enable', 1, '--set', 3, 'right_enable', 1,
    '--set', 8, 'ack', 1, '--set', 9, 'ack', 0, '--set', 11, 'left_enable', 0,
    '--set', 14, 'left_enable', 1, '--set', 16, 'right_reset', 1, '--set', 17, 'right_reset', 0,
    '--set', 18, 'ack', 1, '--set', 20, 'ack', 0];
  const savedTimers = file('dual_timer.fabc', run('build', timers));
  const timing = trace(timers, ...ticks);
  assert.deepEqual(trace(savedTimers, ...ticks), timing);
  assert.equal(timing.nodes.length, 58);
  const at = name => timing.nodes.findIndex(n => n.name === name);
  const highs = name => timing.edges.filter(e => e.after[at(name)]).map(e => e.edge);
  assert.deepEqual(highs('left.pulse'), [7, 18]);
  assert.deepEqual(highs('right.pulse'), [10, 24]);
  assert.deepEqual(highs('irq'), [7, 10, 11, 12, 13, 14, 15, 18, 24, 25]);
  assert.deepEqual(timing.edges.slice(11, 15).map(e => e.after[at('left.count')]), [1, 1, 1, 2]);
  assert.equal(trace(timers, '--panel', 'left.divider.phase', 1, 1).panel.signal, at('left.divider.phase'));
  reject('trace', timers, '--set', 0, 'left.enable', 1);
  compareWasm(savedTimers, ...ticks);
  for (const backend of ['omega', 'wasm', 'verilog'])
    assert.deepEqual(run(backend, timers), run(backend, savedTimers));

  const watch = 'samples/stopwatch/board.fab';
  const buttons = ['--edges', 30, '--set', 0, 'start', 1, '--set', 1, 'start', 0,
    '--set', 7, 'pause', 1, '--set', 8, 'pause', 0, '--set', 11, 'start', 1,
    '--set', 12, 'start', 0, '--set', 27, 'reset', 1, '--set', 28, 'reset', 0,
    '--panel', 'display_pixels', 3, 5];
  const watchTrace = trace(watch, ...buttons);
  const digit = watchTrace.nodes.findIndex(n => n.name === 'digit');
  const glyph = [31599, 11415, 29671, 29647, 23497, 31183, 31215, 29257, 31727, 31695];
  for (const {edge, after} of watchTrace.edges) {
    const active = edge < 7 ? edge + 1 : edge < 11 ? 7 : edge < 27 ? edge - 3 : 0;
    const expected = Math.floor(active / 2) % 10;
    assert.equal(after[digit], expected, 'stopwatch counter at edge ' + edge);
    assert.equal(after[watchTrace.panel.signal], glyph[expected], 'panel at edge ' + edge);
  }
  compareWasm(watch, ...buttons);


  // RAM inside an instance belongs to that instance. Both read address 0,
  // but only the first receives an enabled write.
  const banksSource = file('banks.fab', [
    'component Bank', 'we 1 input', 'addr 1 const 0', 'word 8 const 165',
    'out 8 ram addr addr word we', 'output out', 'end',
    'on 1 const 1', 'off 1 const 0', 'instance a Bank on', 'instance b Bank off'
  ].join('\n'));
  const both = trace(banksSource, '--edges', 2);
  const outputs = both.nodes.flatMap((n, i) => n.op === 'ram' ? [both.edges[1].after[i]] : []);
  assert.deepEqual(outputs, [165, 0]);
  compareWasm(banksSource);

  // All 16 arguments fit the instance line. Setting just the final input
  // verifies that the output port maps to the final positional argument.
  const ports = n => {
    const names = Array.from({length:n}, (_, i) => 'p' + i);
    return ['component Select', ...names.map(k => k+' 1 input'), 'output '+names.at(-1), 'end',
      'zero 1 const 0', 'one 1 const 1', 'instance select Select '+[...names.slice(1).map(()=>'zero'), 'one'].join(' '),
      'result 1 buf select.'+names.at(-1)].join('\n');
  };
  assert.equal(trace(file('ports.fab', ports(16)), '--edges', 1).edges[0].after.at(-1), 1);
  reject('check', file('excess-ports.fab', ports(17)));

  // A short source can expand to the entire signal budget.
  const unit = 'component Unit\nx 1 const 1\noutput x\nend\n';
  const instances = Array.from({length: 256}, (_, i) => 'instance u'+i+' Unit').join('\n');
  const max = file('max.fab', unit + instances);
  assert.equal(trace(max, '--edges', 1).nodes[255].name, 'u255.x');
  reject('check', file('too-many.fab', unit + instances + '\ninstance extra Unit'));


  // Registered reads return the old word on collision. Switching banks
  // must preserve the previous contents even at the same address.
  const ram = 'samples/ram/board.fab';
  const writes = ['--edges', 8, '--set', 0, 'bus_read', 3, '--set', 0, 'bus_write', 3,
    '--set', 0, 'bus_data', 165, '--set', 0, 'bus_enable', 1, '--set', 1, 'bus_enable', 0,
    '--set', 2, 'bus_bank', 1, '--set', 2, 'bus_data', 90, '--set', 2, 'bus_enable', 1,
    '--set', 3, 'bus_enable', 0, '--set', 4, 'bus_bank', 0, '--panel', 'display_pixels', 4, 2];
  const ramBytes = run('build', ram);
  assert.equal(ramBytes.toString('ascii', 0, 4), 'FAB2');
  assert.equal(bytes.toString('ascii', 0, 4), 'FAB1');
  const ramFile = file('ram.fabc', ramBytes);
  assert.deepEqual(run('build', ramFile), ramBytes);
  const banks = trace(ramFile, ...writes);
  assert.deepEqual(banks, trace(ram, ...writes));
  assert.deepEqual(banks.edges.map(e => e.after[banks.panel.signal]), [0, 165, 0, 90, 165, 165, 165, 165]);
  compareWasm(ramFile, ...writes);

  // Exercise the last word of a full bank with a 32-bit data bus.
  // The write address comes from a register updated on the very same edge.
  const full = file('full.fab', [
    'rd 12 input', 'wr 12 reg 4095 rd', 'data 32 input', 'enable 1 input',
    'mem 32 ram rd wr data enable', 'prior 32 reg 0 mem'
  ].join('\n'));
  const changes = ['--edges', 6, '--set', 0, 'data', 4294967295, '--set', 0, 'enable', 1,
    '--set', 1, 'rd', 4095, '--set', 1, 'data', 2147483648, '--set', 2, 'enable', 0, '--set', 2, 'rd', 0];
  const words = trace(full, ...changes);
  assert.deepEqual(words.edges.slice(0, 3).map(e => e.after[4]), [0, 4294967295, 2147483648]);
  assert.equal(words.edges[2].after[5], 4294967295);
  compareWasm(full, ...changes);

  // A bank can feed its own data path through combinational logic.
  const feedback = file('feedback.fab', [
    'zero 1 const 0', 'yes 1 const 1', 'one 4 const 1',
    'bank 4 ram zero zero next yes', 'next 4 add bank one'
  ].join('\n'));
  assert.deepEqual(trace(feedback, '--edges', 6).edges.map(e => e.after[3]), [0, 1, 1, 2, 2, 3]);
  compareWasm(feedback);

  // Maximum node count, many independent banks. No implicit ROM or drivers.
  const many = Array.from({length: 255}, (_, i) => 'bank'+i+' 1 ram x x x x');
  compareWasm(file('many.fab', ['x 1 input', ...many].join('\n')),
    '--set', 0, 'x', 1, '--edges', 3);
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
