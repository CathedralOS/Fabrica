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
  const {status, error, stdout, stderr} = spawnSync(binary, argv.map(String), {maxBuffer: 4 * 1024 * 1024});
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
  const {memory, init, step, stepHeld} = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(wasm))).exports;
  const stride = wire.signalSlots(reference.nodes.length);
  const base = stride * 8 + (stride === 256 && media.length <= 256 ? 256 : 65536);
  const words = reference.nodes.reduce((n, node) =>
    n + (node.op === 'ram' ? 2 ** reference.nodes[node.args[0]].width : 0), 0);
  assert.equal(memory.buffer.byteLength, Math.ceil((base + 4 * words) / 65536) * 65536);
  const cartridge = new Uint8Array(memory.buffer, 8 * stride, media.length);
  cartridge.set(media);
  const values = new Uint32Array(memory.buffer);
  // A fresh replay also has to clear input drives from the previous run.
  // Check the ordinary host contract and the viewer's held-input path.
  for (const unchanged of [step, stepHeld]) {
    init();
    for (const edge of reference.edges) {
      let advance = unchanged;
      for (const [tick, index, value] of inputs) if (edge.edge === tick) {
        values[index] = value;
        advance = step;
      }
      advance();
      for (const [phase, base] of [['before', stride], ['after', 0]]) {
        edge[phase].forEach((v, i) => assert.equal(values[base+i], v,
          [source, edge.edge, phase, reference.nodes[i].name].join(' ')));
      }
    }
    assert.deepEqual([...cartridge], media, 'ROM bytes changed during replay');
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
  const unit = 'component Unit\nx 1 const 1\ny 1 buf x\nz 1 buf y\nq 1 buf z\noutput q\nend\n';
  const instances = Array.from({length: 1024}, (_, i) => 'instance u'+i+' Unit').join('\n');
  const max = file('max.fab', unit + instances);
  assert.equal(trace(max, '--edges', 1).nodes[4095].name, 'u1023.q');
  reject('check', file('too-many.fab', unit + instances + '\ninstance extra Unit'));


  // Each operand occupies a different 256-node page. Include indices
  // 256 and 257, previously the missing-name and private-name sentinels.
  const wiring = Array.from({length:1024}, (_, i) => 'n'+i+' 1 const 0');
  wiring[1] = 'n1 1 reg 0 n256';
  wiring[256] = 'n256 1 const 1';
  wiring[257] = 'n257 1 input';
  wiring[512] = 'n512 8 rom n257';
  wiring[513] = 'n513 1 bit n512 0';
  wiring[1023] = 'n1023 1 input';
  wiring[0] = 'n0 1 ram n2 n257 n513 n1023';
  const bigBoard = file('pages.fab', wiring.join('\n'));
  const encoded = run('build', bigBoard);
  assert.equal(encoded.length, 45064);
  assert.equal(encoded.toString('ascii', 0, 4), 'FAB3');
  assert.deepEqual([...encoded.subarray(11, 16)], [2, 1, 1, 255, 0xe4]);
  const pages = file('pages.fabc', encoded);
  assert.deepEqual(run('build', pages), encoded);
  const pageDrives = ['--edges', 5, '--rom', file('pair.rom', Buffer.of(1,0)),
    '--set', 0, 'n1023', 1, '--set', 2, 'n257', 1, '--panel', 'n513', 1, 1];
  const pageRun = trace(pages, ...pageDrives);
  assert.deepEqual(pageRun.nodes[0].args, [2,257,513,1023]);
  assert.deepEqual(pageRun.edges.map(e => e.after[0]), [0,1,1,1,1]);
  assert.equal(pageRun.edges[0].after[1], 1);
  compareWasm(pages, ...pageDrives);
  const corrupt = (bytes, index, value) => {
    const changed = Buffer.from(bytes);
    changed[index] = value;
    reject('check', file('malformed.fabc', changed));
  };
  corrupt(encoded, 3, 50); // FAB2 cannot carry 1,024 nodes.
  corrupt(bytes, 3, 51);   // FAB3 is noncanonical on a small board.
  corrupt(encoded, 8+44+7, 0x41); // high bits of unused register operand d
  corrupt(encoded, 8+44+7, 0x05); // high bits of unused register operand b
  corrupt(encoded, 5, 5);         // 1,280 signals
  const justWide = file('257.fab', Array.from({length:257}, (_,i) =>
    i ? 'n'+i+' 1 const 0' : 'n0 1 buf n256').join('\n'));
  const firstWide = run('build', justWide);
  assert.equal(firstWide.toString('ascii', 0, 4), 'FAB3');
  assert.equal(firstWide[15], 1);
  corrupt(firstWide, 11, 1); // n257 is out of range
  corrupt(firstWide, 3, 49);

  // FAB4 encodes four independent 16-bit references. Read the ROM through
  // the new memory layout, then feed the value to a high-index RAM port.
  const large = Array.from({length: 4096}, (_, i) => 'n'+i+' 1 const 0');
  large[0] = 'n0 8 ram n1024 n2048 n3072 n4095';
  large[1] = 'n1 32 reg 4294967295 n1';
  large[1024] = 'n1024 1 input';
  large[2048] = 'n2048 1 input';
  large[3072] = 'n3072 8 rom n2048';
  large[4095] = 'n4095 1 input';
  const huge = file('4096.fab', large.join('\n'));
  const packed = run('build', huge);
  assert.equal(packed.length, 196616);
  assert.equal(packed.toString('ascii', 0, 4), 'FAB4');
  assert.deepEqual([...packed.subarray(11, 20)], [0,0,4,0,8,0,12,255,15]);
  const restored = file('4096.fabc', packed);
  assert.deepEqual(run('build', restored), packed);
  for (const target of ['omega', 'verilog', 'wasm'])
    assert.deepEqual(run(target, restored), run(target, huge));
  const drives = ['--edges', 5, '--rom', file('colors.rom', Buffer.of(0x5a, 0xa5)),
    '--set', 0, 'n4095', 1, '--set', 1, 'n2048', 1, '--set', 2, 'n1024', 1];
  assert.deepEqual(run('trace', huge, ...drives), run('trace', restored, ...drives));
  const fullRun = trace(restored, ...drives);
  assert.deepEqual(fullRun.nodes[0].args, [1024,2048,3072,4095]);
  assert.deepEqual(fullRun.edges.map(e => e.after[0]), [0,0x5a,0xa5,0xa5,0xa5]);
  assert.equal(fullRun.edges[0].after[1], 0xffffffff);
  compareWasm(restored, ...drives);
  corrupt(packed, 3, 51);   // FAB3 cannot carry a 4,096-node board.
  corrupt(packed, 11, 1);   // reserved byte
  corrupt(packed, 13, 16);  // operand index 4096
  corrupt(packed, 55, 1);   // name padding
  corrupt(packed, 8+48+7, 1); // unused high byte of b
  reject('check', file('truncated-large.fabc', packed.subarray(0, -1)));
  reject('check', file('long-large.fabc', Buffer.concat([packed, Buffer.of(0)])));
  large[0] = 'n0 1 buf n1024';
  const smallest = run('build', file('1025.fab', large.slice(0, 1025).join('\n')));
  assert.equal(smallest.toString('ascii', 0, 4), 'FAB4');
  corrupt(smallest, 12, 1); // operand 1025
  const wrong = Buffer.from(smallest.subarray(0, -48));
  wrong.writeUInt32LE(1024, 4);
  wrong.writeUInt16LE(1, 12);
  reject('check', file('noncanonical.fabc', wrong));

  // Two independent Thumb cores. A stalled store commits exactly once.
  // Their first disagreeing store must never reach the history buffer.
  const lockstep = 'samples/lockstep/board.fab';
  const sequence = ['--edges', 40, '--panel', 'counters', 16, 2,
    '--set', 5, 'stall', 1, '--set', 8, 'stall', 0,
    '--set', 15, 'inject', 1, '--set', 16, 'inject', 0,
    '--set', 20, 'reset', 1, '--set', 21, 'reset', 0];
  const lockRun = trace(lockstep, ...sequence);
  const lockPins = Object.fromEntries(lockRun.nodes.map((node, i) => [node.name, i]));
  assert.ok(lockPins.counters > 1023);
  assert.equal(lockRun.edges[16].before[lockPins['primary.r0']], 4);
  assert.equal(lockRun.edges[16].before[lockPins['shadow.r0']], 3);
  for (const {edge, before, after} of lockRun.edges) {
    assert.equal(before[lockPins.mismatch], +(edge >= 16 && edge < 20));
    assert.equal(after[lockPins.failed], +(edge >= 16 && edge < 20));
  }
  assert.deepEqual(lockRun.edges.filter(row => row.before[lockPins.write]).map(row => row.edge),
    [1, 8, 12, 22, 26, 30, 34, 38]);
  assert.deepEqual(trace(lockstep, ...sequence, '--from', 21).words,
    [1, 2, 3, ...Array(13).fill(0)]);
  compareWasm(lockstep, ...sequence);

  // Preserve the declared width of the low field, even when it is zero.
  // Reversing the two fields rotates a 32-bit word left by one bit.
  const bus = file('bus.fab', [
    'data 32 input', 'hi 1 slice data 31', 'lo 31 slice data 0',
    'joined 32 concat hi lo', 'field 4 slice joined 3', 'rotated 32 concat lo hi',
    'copy 32 slice data 0', 'sample 32 reg 0 joined', 'held 4 slice sample 3'
  ].join('\n'));
  const busBytes = run('build', bus);
  assert.equal(busBytes.toString('ascii', 0, 4), 'FAB1');
  const savedBus = file('bus.fabc', busBytes);
  assert.deepEqual(run('build', savedBus), busBytes);
  const vectors = [0x80000000, 0xd80000b5, 0x7fffffff, 0xffffffff, 1, 0];
  const busDrives = ['--edges', vectors.length, ...vectors.flatMap((v, i) => ['--set', i, 'data', v])];
  const busRun = trace(savedBus, ...busDrives);
  assert.deepEqual(busRun, trace(bus, ...busDrives));
  assert.deepEqual(busRun.nodes[1], {name: 'hi', width: 1, op: 'slice', args: [0], literal: 31});
  assert.deepEqual(busRun.nodes[3], {name: 'joined', width: 32, op: 'concat', args: [1, 2], literal: 0});
  for (const {edge, before, after} of busRun.edges) {
    const v = vectors[edge], previous = edge ? vectors[edge - 1] : 0;
    const current = [v, v >>> 31, v & 0x7fffffff, v, (v >>> 3) & 15, ((v << 1) | (v >>> 31)) >>> 0, v];
    assert.deepEqual(before, [...current, previous, (previous >>> 3) & 15]);
    assert.deepEqual(after, [...current, v, (v >>> 3) & 15]);
  }
  compareWasm(savedBus, ...busDrives);
  corrupt(busBytes, 8 + 44 + 8, 32);      // Slice starts beyond bit 31.
  corrupt(busBytes, 8 + 2 * 44 + 8, 2);   // Slice ends beyond bit 31.
  corrupt(busBytes, 8 + 3 * 44 + 2, 31);  // Concat would truncate the result.
  corrupt(busBytes, 8 + 3 * 44 + 8, 1);   // Concat has no literal.
  reject('check', file('slice.fab', 'x 8 input\ny 4 slice x 5'));
  reject('check', file('concat.fab', 'x 17 input\ny 32 concat x x'));

  compareWasm('samples/life/board.fab', '--edges', 96, '--set', 32, 'pause', 1, '--set', 48, 'pause', 0,
    '--set', 76, 'reset', 1, '--set', 77, 'reset', 0, '--framebuffer', 'screen', 16, 16);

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

  // A saved circuit uses the same signal names and input log as the source.
  // Future events remain in the log while inspecting an earlier edge.
  const bankDrives = writes.slice(2, -4);
  const explain = (...args) => run('ram', ...args).toString().trim();
  for (const source of [ram, ramFile]) {
    assert.equal(explain(source, 'memory_a', 0, 'before', ...bankDrives), 'memory_a = 0, initial zero');
    assert.equal(explain(source, 'memory_a', 0, 'after', ...bankDrives), 'memory_a[3] = 0, read at edge 0, initial zero');
    assert.equal(explain(source, 'memory_a', 0, 'after', '--address', 3, ...bankDrives),
      'memory_a[3] = 165, written by bus_data at edge 0');
    assert.equal(explain(source, 'memory_b', 3, 'before', ...bankDrives),
      'memory_b[3] = 0, read at edge 2, initial zero');
    assert.equal(explain(source, 'memory_b', 3, 'after', ...bankDrives),
      'memory_b[3] = 90, read at edge 3, written by bus_data at edge 2');
    assert.equal(explain(source, 'memory_a', 3, 'after', ...bankDrives, '--set', 0, 'bus_data', 0),
      'memory_a[3] = 0, read at edge 3, written by bus_data at edge 0');
  }
  const query = ['memory_a', 1, 'after'];
  for (const args of [
    ['missing', 0, 'before'], ['bus_read', 0, 'after'], ['memory_a', 4294967295, 'after'],
    ['memory_a', 1, 'wrong'], ['memory_a', 1], [...query, '--address'], [...query, '--address', 16],
    [...query, '--address', 0, '--address', 0], [...query, '--edges', 4], [...query, '--set', 0, 'bus_read', 16],
    [...query, '--rom', rom], [...query, '--set', 1, 'memory_a', 0]
  ]) reject('ram', ram, ...args);
  reject('trace', ram, '--address', 1);

  // Exercise the last word of a 4,096-word bank with a 32-bit data bus.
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
  assert.equal(explain(full, 'mem', 2, 'before', ...changes.slice(2)),
    'mem[4095] = 4294967295, read at edge 1, written by data at edge 0');

  // The panel describes the display mapping only. A framebuffer uses the
  // same recorded writes as a RAM inspector, independent of the read port.
  const handheld = 'samples/handheld/board.fab';
  const game = 'samples/handheld/program.rom';
  const config = ['--edges', 536, '--rom', game, '--set', 232, 'button', 1, '--set', 244, 'button', 0];
  const display = ['--framebuffer', 'screen', 16, 16];
  const built = file('handheld.fabc', run('build', handheld));
  const draw = trace(built, ...config, ...display);
  reject('ram', built, 'screen', 255, 'after');
  assert.equal(explain(built, 'screen', 255, 'after', ...config.slice(2)),
    'screen[2] = 28, read at edge 255, written by cpu.a at edge 16');
  assert.equal(explain(built, 'screen', 255, 'after', ...config.slice(2), '--address', 2),
    'screen[2] = 227, written by cpu.a at edge 255');
  const signal = name => draw.nodes.findIndex(n => n.name === name);
  assert.deepEqual(draw.panel, {signal: signal('screen'), width: 16, height: 16});
  assert.deepEqual(draw.edges, trace(handheld, ...config).edges);
  const [, address, data, enable] = draw.nodes[draw.panel.signal].args;
  const bitmap = readFileSync(game).subarray(42, 74);
  const stores = draw.edges.filter(e => e.before[enable]);
  assert.equal(stores.length, 64);
  for (let i = 0; i < 32; i++) {
    const first = stores[i], second = stores[32+i];
    assert.deepEqual([first.edge, first.before[address], first.before[data]], [2+7*i, i, bitmap[i]]);
    assert.deepEqual([second.edge, second.before[address], second.before[data]], [237+9*i, i, bitmap[i]^255]);
    assert.equal(second.after[signal('screen')], bitmap[i]); // read before write
  }
  const load = draw.edges.slice(252, 254);
  assert.deepEqual(load.map(e => e.after[signal('cpu.waiting')]), [1, 0]);
  assert.deepEqual(load.map(e => e.after[signal('cpu.pc')]), [22, 24]);
  assert.equal(load[1].after[signal('cpu.a')], 0x1c);
  compareWasm(built, ...config, ...display);
  compareWasm(handheld, '--edges', 536, '--rom', 'samples/handheld/rocket.rom', ...display);

  // Exercise remaining instructions, wraparound, branches and reset during
  // a pending LOAD. Reset cancels the load and leaves RAM intact.
  const code = Buffer.alloc(256);
  code.set([1, 255, 3, 43, 5, 15, 15, 0, 8, 0, 2, 255, 6, 0, 11, 18,
    1, 0, 0, 0, 255, 0, 2, 10, 7, 0, 9, 254]);
  code.set([13, 246], 254); // ROM[10+246] wraps to ROM[0], PC wraps too
  const probe = ['--edges', 16, '--rom', file('probe.rom', code)];
  const states = trace(handheld, ...probe).edges;
  const probeValue = (edge, name) => states[edge].after[signal(name)];
  assert.equal(probeValue(1, 'cpu.a'), 42);
  assert.equal(probeValue(2, 'cpu.a'), 10);
  assert.equal(probeValue(3, 'cpu.x'), 10);
  assert.equal(probeValue(6, 'cpu.x'), 0);
  assert.equal(probeValue(7, 'cpu.pc'), 18);
  assert.equal(probeValue(9, 'cpu.a'), 10);
  assert.equal(probeValue(12, 'cpu.a'), 10);
  assert.equal(probeValue(14, 'cpu.pc'), 0);
  assert.equal(probeValue(14, 'cpu.a'), 1);
  const interrupted = trace(handheld, ...probe, '--set', 12, 'reset', 1);
  assert.deepEqual(['cpu.pc', 'cpu.a', 'cpu.x', 'cpu.waiting', 'screen'].map(
    name => interrupted.edges[12].after[signal(name)]), [0, 0, 0, 0, 10]);
  // The next boot reads the preserved byte before overwriting it.
  const restart = trace(handheld, ...probe.slice(2), '--edges', 18, '--set', 12, 'reset', 1,
    '--set', 13, 'reset', 0);
  assert.equal(restart.edges[17].after[signal('screen')], 10);
  const suppressed = trace(handheld, ...probe, '--set', 4, 'reset', 1);
  assert.equal(suppressed.edges[4].before[enable], 0);
  compareWasm(handheld, ...probe);

  const frame = (...args) => ['trace', handheld, '--rom', game, ...args];
  for (const [name, w, h] of [['screen', 8, 1], ['screen', 4, 8], ['screen', 17, 1],
    ['screen', 0, 4], ['screen', 8, 0], ['screen', 16, 129], ['screen', 2**32, 2**32],
    ['cpu.a', 16, 16], ['missing', 16, 16]]) reject(...frame('--framebuffer', name, w, h));
  const single = ['--panel', 'screen', 4, 2];
  assert.equal(trace(handheld, '--rom', game, ...single).panel.width, 4);
  reject(...frame('--panel', 'screen', 16, 16));
  reject(...frame(...single, ...display));
  reject(...frame(...display, ...single));
  reject(...frame(...display, ...display));
  assert.equal(trace(full, '--framebuffer', 'mem', 1024, 128).panel.height, 128);
  reject('trace', full, '--framebuffer', 'mem', 1024, 129);

  // Large cartridges share the same FEN1 layout. Check every supported
  // address width, including the first width above the old 256-byte limit.
  for (let width = 1; width <= 16; ++width) {
    const size = 2 ** width;
    const source = file('lookup.fab', ['address '+width+' input', 'data 8 rom address',
      'zero 12 const 0', 'last 12 const 4095', 'on 1 const 1', 'word 8 ram last last data on'].join('\n'));
    const image = Buffer.alloc(size);
    image[size-1] = 165;
    image[0] = 17;
    const changes = ['--rom', file('lookup.rom', image), '--edges', 3, '--set', 1, 'address', size-1];
    const lookup = trace(source, ...changes);
    assert.deepEqual(lookup.edges.map(e => e.after[1]), [17, 165, 165]);
    assert.deepEqual(lookup.edges.map(e => e.after[5]), [0, 17, 165]);
    compareWasm(source, ...changes);
  }

  const animation = 'samples/animation/board.fab';
  const frames = 'samples/animation/frames.rom';
  const scene = readFileSync(frames);
  assert.equal(scene.length, 65536);
  const clip = ['--rom', frames, '--framebuffer', 'screen', 64, 32, '--edges', 520,
    '--set', 0, 'reverse', 1, '--set', 256, 'reverse', 0];
  const reel = trace(animation, ...clip);
  const nodeIndex = name => reel.nodes.findIndex(n => n.name === name);
  const savedAnimation = file('animation.fabc', run('build', animation));
  assert.deepEqual(trace(savedAnimation, ...clip), reel);
  assert.equal(reel.panel.signal, nodeIndex('screen'));
  const ramImage = Buffer.alloc(256);
  for (const {edge, before, after} of reel.edges) {
    const addr = edge < 256 ? edge : edge < 512 ? 65280+edge-256 : edge-512;
    const dst = edge % 256;
    assert.equal(before[nodeIndex('reader.address')], addr);
    assert.equal(before[nodeIndex('reader.destination')], dst);
    assert.equal(before[nodeIndex('pixels')], scene[addr]);
    assert.equal(before[nodeIndex('reader.write')], 1);
    assert.equal(after[reel.panel.signal], ramImage[dst]);
    ramImage[dst] = scene[addr];
  }
  compareWasm(savedAnimation, ...clip);
  const held = trace(animation, '--edges', 9, '--rom', frames,
    '--set', 2, 'pause', 1, '--set', 5, 'pause', 0, '--set', 6, 'restart', 1, '--set', 7, 'restart', 0);
  assert.deepEqual(held.edges.map(e => e.before[nodeIndex('reader.write')]), [1,1,0,0,0,1,0,1,1]);
  assert.deepEqual(held.edges.map(e => e.after[nodeIndex('reader.address')]), [1,2,2,2,2,3,0,1,2]);
  const dual = 'tests/rtl/two_ports.fab';
  compareWasm(dual, '--rom', frames, '--edges', 5, '--set', 0, 'enable', 1,
    '--set', 1, 'address', 0xFFFF, '--set', 2, 'address', 0x8000, '--set', 3, 'address', 0x100);
  for (const length of [256, 65535, 65537])
    reject('trace', animation, '--rom', file('size.rom', Buffer.alloc(length)), '--viewer', viewer);
  reject('check', file('too-wide.fab', 'index 17 input\ndata 8 rom index'));
  reject('check', file('mixed.fab', 'x 9 input\ny 16 input\na 8 rom x\nb 8 rom y'));
  reject('trace', animation, '--rom', frames, '--set', 0, 'reverse', 2);
  reject('trace', dual, '--rom', frames, '--set', 0, 'address', 65536);

  // A bank can feed its own data path through combinational logic.
  const feedback = file('feedback.fab', [
    'zero 1 const 0', 'yes 1 const 1', 'one 4 const 1',
    'bank 4 ram zero zero next yes', 'next 4 add bank one'
  ].join('\n'));
  assert.deepEqual(trace(feedback, '--edges', 6).edges.map(e => e.after[3]), [0, 1, 1, 2, 2, 3]);
  compareWasm(feedback);

  // Maximum FAB3 node count, many independent banks. No implicit ROM or drivers.
  const many = Array.from({length: 1023}, (_, i) => 'bank'+i+' 1 ram x x x x');
  compareWasm(file('many.fab', ['x 1 input', ...many].join('\n')),
    '--set', 0, 'x', 1, '--edges', 3);

  // Use all 4,096 signals with 3,968 independent RAM banks. This stresses
  // code size, RAM offsets and the viewer's embedded engine record.
  const bankRows = many.slice(0, 31);
  const blocks = Array.from({length: 127}, (_, i) => 'instance group'+i+' Block x');
  const dense = file('dense.fab', ['component Block', 'x 1 input', ...bankRows,
    'output bank0', 'end', 'x 1 input', ...blocks, ...bankRows].join('\n'));
  compareWasm(dense, '--set', 0, 'x', 1, '--edges', 3);
  for (const target of ['omega', 'verilog']) assert.ok(run(target, dense).length);
  compareWasm(counter, '--set', 10, 'reset', 1, '--set', 11, 'reset', 0);
  const ramp = file('ramp.rom', Uint8Array.from({length: 256}, (_, i) => i));
  const shifts = [0, 1, 2, 3, 4, 31, 32, 33, 2**31, 2**32-1];
  compareWasm('tests/rtl/operators.fab', '--rom', ramp, '--set', 0, 'small', 7,
    '--set', 1, 'address', 255, ...shifts.flatMap((n, i) => ['--set', i, 'module', n]));
  const wide = Array.from({length: 1023}, (_,i) => 'n'+i+' 32 shl x x');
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
