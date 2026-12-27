// An instruction-level model for the Thumb subset. Arithmetic uses exact JS
// integer sums in both signed and unsigned ranges, independently of the ALU.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readTrace} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'tests/thumb_unit.fab';
const initial = {
  pc: 0x08000000, r0: 0, r1: 0, r2: 0, r3: 0, r4: 0, r5: 0, r6: 0, r7: 0,
  n: 0, z: 0, c: 0, v: 0, fault: 0
};
const registers = Object.keys(initial);
const reg = n => 'r' + (n & 7);
const signed = (word, bits) => (word << (32 - bits)) >> (32 - bits);
const address = (s, op) => (s[reg(op >> 3)] + 2 * ((op >> 6) & 31)) >>> 0;

function arithmetic(s, left, right, subtract, adjustment = 0) {
  const sum = (subtract ? left - right : left + right) + adjustment;
  const signedSum = (left | 0) + (subtract ? -(right | 0) : right | 0) + adjustment;
  s.c = Number(subtract ? sum >= 0 : sum > 0xffffffff);
  s.v = Number(signedSum < -0x80000000 || signedSum > 0x7fffffff);
  return sum >>> 0;
}

// Format 4 shifts use the low byte of Rs. Shift one bit at a time so
// counts of 32, larger counts and rotations retain the last outgoing bit.
function registerShift(s, kind, value, count) {
  for (let i = 0; i < (count & 255); ++i) {
    s.c = kind === 2 ? value >>> 31 : value & 1;
    if (kind === 2) value = value << 1;
    if (kind === 3) value = value >>> 1;
    if (kind === 4) value = value >> 1;
    if (kind === 7) value = (value >>> 1) | (s.c << 31);
  }
  return value;
}

function registerAlu(s, kind, rd, rs) {
  const left = s[rd];
  let result;
  switch (kind) {
    case 0: case 8: result = left & rs; break; // AND, TST
    case 1: result = left ^ rs; break;
    case 2: case 3: case 4: case 7:
      result = registerShift(s, kind, left, rs);
      break;
    case 5: result = arithmetic(s, left, rs, false, s.c); break;
    case 6: result = arithmetic(s, left, rs, true, s.c - 1); break;
    case 9: result = arithmetic(s, 0, rs, true); break;
    case 10: result = arithmetic(s, left, rs, true); break;
    case 11: result = arithmetic(s, left, rs, false); break;
    case 12: result = left | rs; break;
    case 13: // MULS preserves C and V on this core.
      result = Number(BigInt.asUintN(32, BigInt(left) * BigInt(rs)));
      break;
    case 14: result = left & ~rs; break;
    case 15: result = ~rs; break;
  }
  s.n = result >>> 31;
  s.z = Number(result === 0);
  if (kind !== 8 && kind !== 10 && kind !== 11) s[rd] = result >>> 0; // TST, CMP, CMN
}

function execute(s, {instruction: op, reset, ready, read_data}) {
  if (reset) return Object.assign(s, initial);
  if (s.fault) return;
  const group = op >> 11, rd = reg(op), rs = s[reg(op >> 3)];
  let next = s.pc + 2;
  if (group < 8) {
    let result, destination = rd;
    if (group < 3) {
      const amount = (op >> 6) & 31;
      if (group === 0) {
        result = (rs << amount) >>> 0;
        if (amount) s.c = (rs >>> (32 - amount)) & 1;
      } else {
        // LSR and ASR encode a shift of 32 as zero.
        const shift = amount || 32;
        s.c = (rs >>> (shift - 1)) & 1;
        const value = group === 1 ? rs : rs | 0;
        result = Math.floor(value / 2 ** shift) >>> 0;
      }
    } else if (group === 3) {
      const arg = (op >> 6) & 7;
      result = arithmetic(s, rs, op & 1024 ? arg : s[reg(arg)], op & 512);
    } else {
      destination = reg(op >> 8);
      const imm = op & 255;
      result = group === 4 ? imm : arithmetic(s, s[destination], imm, group !== 6);
    }
    s.n = result >>> 31;
    s.z = Number(result === 0);
    if (group !== 5) s[destination] = result; // CMP updates flags only
  } else if ((op & 0xfc00) === 0x4000) {
    registerAlu(s, (op >> 6) & 15, rd, rs);
  } else if (group === 16 || group === 17) {
    if (address(s, op) % 2) {
      s.fault = 1;
      return;
    }
    if (!ready) return;
    if (group === 17) s[rd] = read_data;
  } else if (op >= 0xd000 && op < 0xde00) {
    const {n, z, c, v} = s;
    const conditions = [
      z, !z, c, !c, n, !n, v, !v,
      c && !z, !c || z, n === v, n !== v, !z && n === v, z || n !== v
    ];
    if (conditions[(op >> 8) & 15]) next = s.pc + 4 + 2 * signed(op, 8);
  } else if (group === 28) {
    next = s.pc + 4 + 2 * signed(op, 11);
  } else {
    s.fault = 1;
    return;
  }
  s.pc = next >>> 0;
}

const issue = (instruction, ready = 1, read_data = 0, reset = 0) => ({instruction, ready, read_data, reset});
const restart = issue(0x8000, 1, 0, 1);
const cycles = [];
const program = (...words) => cycles.push(...words.map(op => issue(op)));

// Signed overflow in both directions, carry, borrow and zero. Every
// condition sees true and false cases, including the signed comparisons.
for (const setup of [
  [0x2000], [0x2002, 0x2801], [0x2000, 0x2801],
  [0x2001, 0x07c0, 0x3801], [0x2001, 0x07c0, 0x3801, 0x3001]
]) {
  cycles.push(restart);
  program(...setup);
  for (let cond = 0; cond < 14; ++cond) program(0xd000 + cond * 256 + (cond % 2 ? 128 : 127));
}
program(0x0001, 0x0802, 0x1003, 0x1804, 0x1a05, 0x1dc6, 0x1fc7, 0xe400, 0xe3ff, 0xe7fe);
cycles.push(restart);
// Base FFFFFFFE wraps at offset 2. Stall a STORE and then a LOAD, with
// changing read data during the wait. The load writes its own base.
program(0x3802, 0x21a5, 0x0209, 0x31fe);
cycles.push(issue(0x8041, 0), issue(0x8041), issue(0x8fc0, 0, 1),
  issue(0x8fc0, 0, 2), issue(0x8fc0, 1, 0xfffd), issue(0x8001, 0));
program(0x2209, 0x8810, 0xe001); // sticky alignment fault
cycles.push(restart, issue(0x2101, 0), issue(0x8808, 0), restart);
program(0xde00, 0x2405, 0x8000); // unsupported instruction freezes execution
cycles.push(restart, issue(0x8800, 0), issue(0x8800, 1, 0xffff, 1));

const alu = (op, rd, rs) => 0x4000 | (op << 6) | (rs << 3) | rd;
// ADC crosses INT_MAX using only carry-in, then SBC borrows back. TST,
// CMP and CMN leave both operands available for an aliased multiply.
program(0x2001, 0x07c0, 0x3801, 0x2101, alu(5, 0, 2), alu(6, 0, 2),
  alu(11, 0, 1), alu(8, 0, 1), alu(10, 0, 1), alu(13, 0, 0));
program(alu(9, 0, 1), alu(14, 0, 1), alu(1, 0, 1), alu(0, 0, 1),
  alu(15, 0, 0), alu(12, 0, 1));
program(0x2301, 0x07db, 0x3301); // r3 = 0x80000001
const shifts = [2, 3, 4, 7];
for (const count of [0, 1, 31, 32, 33, 64, 255, 256]) {
  if (count === 256) program(0x2101, 0x0209);
  else program(0x2100 + count);
  for (const kind of shifts) program(0x0018, alu(kind, 0, 1)); // copy r3 before each shift
}

const args = ['trace', board, '--edges', String(cycles.length)];
cycles.forEach((pins, edge) => {
  for (const [name, value] of Object.entries(pins))
    if (value !== cycles[edge - 1]?.[name]) args.push('--set', String(edge), name, String(value));
});
assert.ok((args.length - 4) / 4 <= 256);
const {nodes, edges} = readTrace(execFileSync(cli, args, {maxBuffer: 4 * 1024 * 1024}));
const index = Object.fromEntries(nodes.map((node, i) => [node.name, i]));
const module = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step} = new WebAssembly.Instance(module).exports;
const slots = nodes.length <= 256 ? 256 : 1024;
const after = new Uint32Array(memory.buffer, 0, slots);
const before = new Uint32Array(memory.buffer, slots * 4, slots);

function check(values, s, pins, phase) {
  const op = pins.instruction;
  function expect(name, value) {
    const actual = values[index[name]];
    if (actual !== value) assert.equal(actual, value, phase + ' 0x' + op.toString(16) + ' ' + name);
  }
  for (const name of registers) expect(name, s[name]);
  const memoryOp = (op >> 12) === 8;
  const valid = memoryOp && !pins.reset && !s.fault && address(s, op) % 2 === 0;
  expect('load', Number(valid && op >= 0x8800));
  expect('store', Number(valid && op < 0x8800));
  if (memoryOp) {
    expect('address', address(s, op));
    expect('data', s[reg(op)] & 65535);
  }
}

function tick(s, pins, trace) {
  for (const name in pins) after[index[name]] = pins[name];
  step();
  if (trace) check(trace.before, s, pins, 'native before ' + trace.edge);
  check(before, s, pins, 'Wasm before');
  execute(s, pins);
  check(after, s, pins, 'Wasm after');
  if (trace) check(trace.after, s, pins, 'native after ' + trace.edge);
}

init();
const reference = {...initial};
assert.equal(edges.length, cycles.length);
for (const edge of edges) tick(reference, cycles[edge.edge], edge);

// Save the entire Wasm signal array after real instructions have seeded
// the registers. Restore it before each opcode so a fault cannot mask the next.
const even = [0x3802, 0x2101, 0x07c9, 0x22fe, 0x237e, 0x061b,
  0x2496, 0x0224, 0x252a, 0x2600, 0x27a0, 0x057f, 0x2901];
const odd = [...even, 0x3001, 0x3101, 0x3201, 0x3301, 0x3401, 0x3501, 0x3601, 0x3701, 0x2e02];
for (const program of [even, odd]) {
  init();
  const seed = {...initial};
  for (const op of program) tick(seed, issue(op));
  const saved = after.slice();
  for (let op = 0; op < 65536; ++op) {
    after.set(saved);
    tick({...seed}, issue(op, Number(program === even), op ^ 0x5a5a));
    if ((op >> 12) === 8) {
      after.set(saved);
      tick({...seed}, issue(op, Number(program === odd), 0xffff));
    }
  }
}

// Load all 256 shift counts with high bits set. INT_MIN - 1 sets C and V,
// but the result has a clear sign bit. ROR by 0 preserves C, ROR by 32 clears it.
init();
const shiftSeed = {...initial};
for (const op of [0x2001, 0x07c0, 0x3801]) tick(shiftSeed, issue(op));
const shiftState = after.slice();
for (let count = 0; count < 256; ++count) {
  for (const kind of shifts) {
    after.set(shiftState);
    const state = {...shiftSeed};
    tick(state, issue(0x8831, 1, 0xff00 + count)); // LDRH r1, [r6]
    tick(state, issue(alu(kind, 0, 1)));
  }
}

// The largest backward branch moves the byte PC by 4 - 2048. Cross zero
// in both directions without directly writing an internal register.
init();
const wrap = {...initial};
const backward = issue(0xe400);
for (let i = 0; i <= Math.floor(initial.pc / 2044); ++i) tick(wrap, backward);
assert.ok(wrap.pc >= 0xfffff800);
tick(wrap, issue(0xe3ff));
assert.ok(wrap.pc < 2048);
console.log('Passed Thumb flags, control flow, memory timing, faults and all 65,536 encodings in two states.');
