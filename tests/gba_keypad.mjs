// Model a sampled keypad condition, then follow its interrupt through IE/IF/IME.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'tests/gba_keypad.fab';
const input = 0x04000130, cnt = input + 2;
const ie = 0x04000200, flags = ie + 2, ime = ie + 8, source = 1 << 12;
const cycle = (pressed, address = input, data, byte = 0) => ({
  reset: 0, address, byte, data: data ?? 0, write: Number(data !== undefined), pressed
});
const reset = {...cycle(1, cnt, 0xffff), reset: 1};
const cycles = [
  // Latch while masked. Enabling both gates exposes the old request.
  // Acknowledge while held, add another selected key and release just one.
  cycle(1, cnt, 0x4003), cycle(1), cycle(1, ie, source), cycle(1, ime, 1),
  cycle(1, flags, 0xff10, 1), cycle(1, flags + 1, 0xef10, 1),
  cycle(1), cycle(3), cycle(2), cycle(0),
  // A fresh request wins over a simultaneous write-one-to-clear.
  cycle(2, flags, source), cycle(2, ime, 0), cycle(2, ime, 1),
  {...cycle(2, flags, source), write: 0}, cycle(2, flags, source), cycle(0),

  // Require both selected keys, ignoring unrelated buttons. A change
  // from one true condition to another does not re-arm the interrupt.
  cycle(0x201, cnt, 0xc201), cycle(1), cycle(0x200), cycle(0x203),
  cycle(0x201, flags, source), cycle(0x201, cnt, 0x4001), cycle(1),
  cycle(1, cnt, 1), cycle(1, cnt, 0x4001), cycle(1), cycle(0),
  cycle(0x3ff, cnt, 0xc000), cycle(0x3ff, cnt, 0x4000), cycle(0x3ff),

  // Read-only input, reserved bits, both byte lanes, a denied control
  // write, an odd halfword store and addresses outside the four-byte map.
  cycle(0x155, input, 0xffff), cycle(0x2aa, input + 1, 0, 1),
  cycle(0, cnt, 0xffff), cycle(0, cnt, 0xee81, 1), cycle(0, cnt + 1, 0xfe42, 1),
  {...cycle(0, cnt, 0), write: 0}, cycle(0, cnt + 1, 0x4001),
  ...[input - 1, cnt + 2, cnt + 0x10000, cnt + 0x80000000].map(a => cycle(0, a, 0)),
  // Reset overrides the store and a fresh match. A held key can interrupt
  // again after reconfiguration, including a reset with a latched flag.
  reset, cycle(1, cnt, 0x4001), cycle(1), reset, cycle(1, cnt, 0x4001), cycle(1)
];

const args = ['trace', board, '--edges', String(cycles.length)];
cycles.forEach((pins, edge) => {
  for (const [name, level] of Object.entries(pins))
    if (level !== cycles[edge - 1]?.[name]) args.push('--set', String(edge), name, String(level));
});
const {nodes, edges} = readTrace(execFileSync(cli, args));
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
const module = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step} = new WebAssembly.Instance(module).exports;
const slots = signalSlots(nodes.length);
const after = new Uint32Array(memory.buffer, 0, slots);
const before = new Uint32Array(memory.buffer, 4 * slots, slots);

let control = 0, previous = false, pending = 0, enabled = 0, master = 0;
function check(pins, native, wasm, phase) {
  const {address, pressed} = pins;
  const keys = 0x3ff ^ pressed;
  const selected = control & 0x3ff;
  const pressedMask = selected & pressed;
  const match = !!(control & 0x4000) && pressedMask !== 0 &&
    (!(control & 0x8000) || pressedMask === selected);
  const request = Number(!pins.reset && match && !previous);
  const port = address - address % 2;
  const expected = {
    'keypad.mapped': Number(port === input || port === cnt),
    'keypad.value': port === input ? keys : port === cnt ? control : 0,
    'keypad.keys': keys, 'keypad.control': control, 'keypad.request': request,
    requests: request * source, 'irq.pending': pending, 'irq.enabled': enabled,
    'irq.master': master, 'irq.line': Number(master && (pending & enabled) !== 0)
  };
  for (const [name, value] of Object.entries(expected)) {
    assert.equal(native[id[name]], value, 'native ' + phase + ' ' + name);
    assert.equal(wasm[id[name]], value, 'Wasm ' + phase + ' ' + name);
  }
  return {port, match, request};
}
function clock(pins, {port, match, request}) {
  if (pins.reset) {
    control = pending = enabled = master = 0;
    previous = false;
    return;
  }
  previous = match;
  if (pins.write) {
    const shift = pins.byte && pins.address % 2 ? 8 : 0;
    const mask = pins.byte ? 255 << shift : 65535;
    const bits = (pins.data << shift) & mask;
    if (port === cnt) control = ((control & ~mask) | bits) & 0xc3ff;
    if (port === flags) pending &= ~bits;
    if (port === ie) enabled = ((enabled & ~mask) | bits) & 0x3fff;
    if (port === ime && (mask & 1)) master = bits & 1;
  }
  if (request) pending |= source;
}
init();
assert.equal(edges.length, cycles.length);
for (const row of edges) {
  const pins = cycles[row.edge];
  for (const [name, value] of Object.entries(pins)) after[id[name]] = value;
  step();
  clock(pins, check(pins, row.before, before, 'before ' + row.edge));
  check(pins, row.after, after, 'after ' + row.edge);
}

// Sample a release between presses so every true condition must pulse.
// Check all ten-key masks against every possible combination in each mode.
init();
const request = id['keypad.request'];
for (const mode of [0x4000, 0xc000]) {
  for (let mask = 0; mask < 1024; ++mask) {
    after[id.address] = cnt;
    after[id.write] = 1;
    after[id.data] = mode | mask;
    after[id.pressed] = 0;
    step();
    after[id.write] = 0;
    after[id.address] = input;
    for (let keys = 0; keys < 1024; ++keys) {
      after[id.pressed] = keys;
      step();
      const expected = mode === 0x4000 ? !!(keys & mask) : mask !== 0 && !(mask & ~keys);
      if (before[request] !== Number(expected)) assert.fail('mode ' + mode + ' mask ' + mask + ' keys ' + keys);
      assert.equal(before[id['keypad.value']], 1023 - keys);
      assert.equal(after[request], 0);
      after[id.pressed] = 0;
      step();
    }
  }
}
console.log('Passed KEYINPUT, KEYCNT, held-key IRQ acknowledgement and all 2,097,152 mask/key combinations.');
