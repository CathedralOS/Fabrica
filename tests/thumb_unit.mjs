// An instruction-level model for the Thumb subset. Arithmetic uses exact JS
// integer sums in both signed and unsigned ranges, independently of the ALU.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'tests/thumb_unit.fab';
const initial = {
  pc: 0x08000000, r0: 0, r1: 0, r2: 0, r3: 0, r4: 0, r5: 0, r6: 0, r7: 0,
  r8: 0, r9: 0, r10: 0, r11: 0, r12: 0, r13: 0, r14: 0,
  n: 0, z: 0, c: 0, v: 0, fault: 0
};
const registers = Object.keys(initial);
const reg = n => 'r' + (n & 7);
const signed = (word, bits) => (word << (32 - bits)) >> (32 - bits);

function transfer(s, op) {
  const stack = (op & 0xf600) === 0xb400;
  if (stack || (op >> 12) === 0xc) {
    // The lowest register occupies the lowest address for either direction.
    const load = !!(op & 0x800), list = [];
    for (let r = 0; r < 8; ++r) if (op & (1 << r)) list.push(reg(r));
    if (stack && (op & 256)) list.push(load ? 'pc' : 'r14');
    const offset = s.pending?.offset ?? 0;
    const rd = list[offset], rb = stack ? 'r13' : reg(op >> 8);
    // LDMIA may have overwritten its base before the transfer is finished.
    const base = s.pending?.base ?? s[rb];
    const push = stack && !load;
    const end = (base + (push ? -4 : 4) * list.length) >>> 0;
    return {
      rd, word: true, load, base, end, more: offset + 1 < list.length,
      writeback: load && list.includes(rb) ? null : rb,
      storeBase: !load && rd === rb && offset > 0,
      aligned: list.length !== 0 && base % 4 === 0,
      address: ((push ? end : base) + 4 * offset) >>> 0
    };
  }
  const base = s[reg(op >> 3)];
  const format = op >> 12;
  let address, rd = reg(op), size = 4, load = !!(op & 0x800), extend = false;
  if ((op >> 11) === 9) {
    rd = reg(op >> 8);
    address = (Math.floor((s.pc + 4) / 4) + (op & 255)) * 4;
  } else if (format === 5) {
    // STR, STRH, STRB, LDRSB, LDR, LDRH, LDRB, LDRSH.
    const kind = (op >> 9) & 7;
    size = [4, 2, 1, 1, 4, 2, 1, 2][kind];
    load = kind >= 3;
    extend = kind === 3 || kind === 7;
    address = base + s[reg(op >> 6)];
  } else if (format >= 6 && format <= 8) {
    size = format === 6 ? 4 : format === 7 ? 1 : 2;
    address = base + ((op >> 6) & 31) * size;
  } else if (format === 9) {
    rd = reg(op >> 8);
    address = s.r13 + 4 * (op & 255);
  } else return null;
  return {rd, word: size === 4, byte: size === 1, load, extend,
    address: address >>> 0, aligned: address % size === 0};
}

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

function execute(s, {instruction, reset, ready, read_data, hold}) {
  if (reset) return Object.assign(s, initial, {pending: null});
  if (hold || s.fault) return;
  const op = s.pending?.op ?? instruction;
  const bus = transfer(s, op);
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
  } else if ((op & 0xfc00) === 0x4400) {
    const kind = (op >> 8) & 3;
    const source = (op >> 3) & 15, destination = (op & 7) | ((op >> 4) & 8);
    const read = i => i === 15 ? (s.pc + 4) >>> 0 : s['r' + i];
    const right = read(source);
    if (kind === 3) {
      // BX requires a Thumb address. Bit 7 would select BLX.
      if (destination !== 0 || !(right & 1)) {
        s.fault = 1;
        return;
      }
      next = right - 1;
    } else if (destination < 8 && source < 8) {
      s.fault = 1;
      return;
    } else if (kind === 1) {
      const diff = arithmetic(s, read(destination), right, true);
      s.n = diff >>> 31;
      s.z = Number(diff === 0);
    } else {
      const result = kind === 0 ? (read(destination) + right) >>> 0 : right;
      if (destination === 15) next = result & ~1;
      else s['r' + destination] = result;
    }
  } else if (bus) {
    if (!bus.aligned) {
      s.fault = 1;
      return;
    }
    if (!ready) return;
    if (bus.word && s.pending?.low === undefined) {
      s.pending = {op, base: bus.base, offset: s.pending?.offset ?? 0, low: read_data};
      return;
    }
    if (bus.load) {
      let result = read_data;
      if (bus.word) result = s.pending.low + 65536 * read_data;
      if (bus.byte) result = bus.address & 1 ? read_data >>> 8 : read_data & 255;
      if (bus.extend) result = signed(result, bus.byte ? 8 : 16) >>> 0;
      if (bus.rd === 'pc') next = result & ~1;
      else s[bus.rd] = result;
    }
    if (bus.more) {
      s.pending = {op, base: bus.base, offset: s.pending.offset + 1};
      return;
    }
    if (bus.writeback) s[bus.writeback] = bus.end;
    s.pending = null;
  } else if ((op >> 12) === 0xa) {
    const base = op & 0x800 ? s.r13 : Math.floor((s.pc + 4) / 4) * 4;
    s[reg(op >> 8)] = (base + 4 * (op & 255)) >>> 0;
  } else if ((op >> 8) === 0xb0) {
    s.r13 = (s.r13 + (op & 128 ? -4 : 4) * (op & 127)) >>> 0;
  } else if (op >= 0xd000 && op < 0xde00) {
    const {n, z, c, v} = s;
    const conditions = [
      z, !z, c, !c, n, !n, v, !v,
      c && !z, !c || z, n === v, n !== v, !z && n === v, z || n !== v
    ];
    if (conditions[(op >> 8) & 15]) next = s.pc + 4 + 2 * signed(op, 8);
  } else if (group === 28) {
    next = s.pc + 4 + 2 * signed(op, 11);
  } else if (group === 30) {
    s.r14 = (s.pc + 4 + signed(op, 11) * 4096) >>> 0;
  } else if (group === 31) {
    // A suffix consumes the old LR, even if no prefix preceded it.
    next = (s.r14 + 2 * (op & 0x7ff)) & ~1;
    s.r14 = ((s.pc + 2) | 1) >>> 0;
  } else {
    s.fault = 1;
    return;
  }
  s.pc = next >>> 0;
}

const issue = (instruction, ready = 1, read_data = 0, reset = 0) => ({instruction, ready, read_data, reset, hold: 0});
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

function trace(inputs) {
  const args = ['trace', board, '--edges', String(inputs.length)];
  inputs.forEach((pins, edge) => {
    for (const [name, value] of Object.entries(pins))
      if (value !== inputs[edge - 1]?.[name]) args.push('--set', String(edge), name, String(value));
  });
  assert.ok((args.length - 4) / 4 <= 256);
  return readTrace(execFileSync(cli, args, {maxBuffer: 4 * 1024 * 1024}));
}
const {nodes, edges} = trace(cycles);
const index = Object.fromEntries(nodes.map((node, i) => [node.name, i]));
const module = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
const {memory, init, step} = new WebAssembly.Instance(module).exports;
const slots = signalSlots(nodes.length);
const after = new Uint32Array(memory.buffer, 0, slots);
const before = new Uint32Array(memory.buffer, slots * 4, slots);

function check(values, s, pins, phase) {
  const op = s.pending?.op ?? pins.instruction;
  function expect(name, value) {
    const actual = values[index[name]];
    if (actual !== value) assert.equal(actual, value, phase + ' 0x' + op.toString(16) + ' ' + name);
  }
  for (const name of registers) expect(name, s[name]);
  const bus = transfer(s, op);
  const valid = bus?.aligned && !pins.reset && !pins.hold && !s.fault;
  if (pins.hold) expect('cpu.retire', 0);
  const second = s.pending?.low !== undefined;
  expect('second', Number(second));
  expect('load', valid && bus.load ? 1 : 0);
  expect('store', valid && !bus.load ? 1 : 0);
  expect('byte', valid && bus.byte ? 1 : 0);
  if (bus?.rd) {
    const value = bus.storeBase ? bus.end : bus.rd === 'pc' ? (s.pc + 4) >>> 0 : s[bus.rd];
    expect('address', (bus.address + (second ? 2 : 0)) >>> 0);
    if (bus.byte && !bus.load) expect('data', (value & 255) * 0x101);
    else expect('data', second ? value >>> 16 : value & 65535);
  }
}

function tick(s, pins, trace) {
  for (const name in pins) after[index[name]] = pins[name];
  step();
  if (pins.hold) {
    // Check internal state too, including the halfword, list mask and cursor.
    nodes.forEach(({op, name, literal}, i) => {
      if (op !== 'reg') return;
      assert.equal(after[i], pins.reset ? literal : before[i], 'Wasm hold ' + name);
      if (trace) assert.equal(trace.after[i], pins.reset ? literal : trace.before[i], 'native hold ' + name);
    });
  }
  if (trace) check(trace.before, s, pins, 'native before ' + trace.edge);
  check(before, s, pins, 'Wasm before');
  execute(s, pins);
  check(after, s, pins, 'Wasm after');
  if (trace) check(trace.after, s, pins, 'native after ' + trace.edge);
}

function compare(inputs, samples) {
  init();
  const reference = {...initial};
  assert.equal(samples.length, inputs.length);
  for (const edge of samples) tick(reference, inputs[edge.edge], edge);
}
function acceptedStores(samples) {
  return samples.filter(({before: v}) => v[index.ready] && v[index.store])
    .map(({before: v}) => [v[index.address], v[index.data]]);
}
compare(cycles, edges);

// The DMA controller can take the bus even when ready is high. Vary fetch
// and read data during the hold to expose any accidental CPU progress.
const held = (op, ready = 1) => ({...issue(op, ready, 0xdead), hold: 1});
const heldReset = {...restart, hold: 1};
const dma = [
  issue(0x3801), held(0x3001), held(0xf000, 0), held(0xde00), issue(0x3001),
  held(0x7001), held(0x7801), held(0x8001), held(0x8801),
  // LDR r1,[r0]. Hold before either half, including a wait for the high half.
  held(0x6801), issue(0x6801, 1, 0x5678), held(0xde00), issue(0x8000, 0),
  held(0x2001, 0), held(0xde00), issue(0xde00, 1, 0x1234),
  // STMIA r3!,{r1,r2}. Suspend between words and on both upper halves.
  issue(0x222a), issue(0xc306), held(0xde00), issue(0xde00),
  held(0xde00), issue(0xde00), held(0xde00), issue(0xde00),
  // Reset wins over hold halfway through the final word of LDMIA.
  issue(0xcb06, 1, 1), issue(0xde00, 1, 2), issue(0xde00, 1, 3),
  held(0xde00), heldReset, issue(0x2001),
  // A held unaligned access cannot fault. A real fault survives a hold.
  held(0x8801), issue(0x2109), issue(0xde00), held(0x2000), heldReset, issue(0x2201)
];
const dmaEdges = trace(dma).edges;
compare(dma, dmaEdges);
assert.deepEqual(acceptedStores(dmaEdges), [[0, 0x5678], [2, 0x1234], [4, 42], [6, 0]]);

const high = (kind, dst, src) => 0x4400 | (kind << 8) | ((dst & 8) << 4) | (src << 3) | (dst & 7);
// BL to +0x20, save LR in r8, BL to +0x40, then return twice with BX LR.
const calls = [0xf000, 0xf80e, 0x46f0, 0xf000, 0xf80d, 0x4770, 0x46c6, 0x4770].map(op => issue(op));
function sequence(...ops) {
  calls.push(restart, ...ops.map(op => issue(op)));
}
// Read PC at FFFFFFFE, keep bit one of the wrapped result, and exercise
// both PC operands of ADD. High ADD and MOV never change the flags.
sequence(0x3802, high(2, 15, 0), high(2, 8, 15), high(2, 15, 8), high(0, 15, 15),
  high(0, 8, 8), high(1, 8, 8), high(1, 15, 8), high(1, 0, 15));
sequence(0x2001, 0x07c0, high(2, 13, 0), 0x2101, high(1, 13, 1), high(0, 15, 1));
sequence(0x3801, high(2, 14, 0), high(2, 15, 0), 0xffff); // target and link wrap
sequence(0xf801, 0xf400, 0xffff, 0xf7ff, 0xf800); // lone suffix and negative prefixes
sequence(0xf3ff, high(2, 9, 14), 0xf000, 0xf800); // a prefix can be overwritten
sequence(0x2003, 0x4700, high(2, 9, 15)); // BX r0 to halfword address 2
// Low-low encodings, reserved BX bits, BLX and ARM-state targets fault.
// Attempt both a register write and a call while the fault is latched.
for (const bad of [0x4401, 0x4501, 0x4601, 0x4701, 0x4780, 0x4708, 0x4778, 0xe800])
  sequence(0x2003, 0x2102, high(2, 14, 0), bad, 0x2209, 0xf000, 0xf801);
const links = trace(calls).edges;
compare(calls, links);
assert.deepEqual(links.slice(0, 8).map(edge => edge.after[index.pc] - initial.pc),
  [2, 0x20, 0x22, 0x24, 0x40, 0x26, 0x28, 4]);
assert.equal(links[7].after[index.r14], initial.pc + 5);

// LDR literal at PC+2 rounds the pipeline PC down to a word boundary.
// Only the accepted low half selects the instruction for the second beat.
const transfers = [
  issue(0x2001), issue(0x4cff, 0, 0x1111), issue(0x4cff, 1, 0x5678),
  issue(0x2100, 0, 0x2222), issue(0x8001, 1, 0x1234),
  // Store r4 through base FFFFFFFC + 4. Stall both phases.
  issue(0x2000), issue(0x3804), issue(0x6044, 0), issue(0x6044),
  issue(0x4fff, 0), issue(0xde00),
  // SP-relative STR/LDR at the largest offset, then load the base itself.
  issue(high(2, 13, 0)), issue(0x94ff), issue(0x94ff),
  issue(0x9fff, 1, 0xabcd), issue(0x9fff, 1, 0xface),
  issue(0x6800, 1, 16), issue(0x6800, 1, 0x1200),
  // Base, offset and data all name r0. Both halves use the original r0.
  issue(0x5000), issue(0x5000), issue(0x5800, 1, 3), issue(0x5800, 1, 0x8000),
  // A wrapped literal PC addresses byte zero, and the PC wraps on completion.
  restart, issue(0x3802), issue(high(2, 15, 0)), issue(0x4800), issue(0x4800),
  // A denied first access can be replaced. A reset cancels a pending half.
  issue(0x4900, 0), issue(0x2207), issue(0x4900, 1, 0x5555), restart,
  issue(0x6000), issue(0xffff, 0, 0, 1), issue(0x2301)
];
for (const op of [0x6000, 0x6800, 0x5040, 0x5840, 0x9000, 0x9800]) {
  // Address two is halfword aligned but illegal for a word transfer.
  transfers.push(restart, issue(0x2002), issue(high(2, 13, 0)), issue(op, 0), issue(0x2209));
}
const busTrace = trace(transfers).edges;
compare(transfers, busTrace);
assert.equal(busTrace[2].before[index.address], initial.pc + 1024);
assert.equal(busTrace[4].after[index.r4], 0x12345678);
assert.equal(busTrace[8].before[index.address], 0);
assert.equal(busTrace[8].before[index.data], 0x5678);
assert.equal(busTrace[10].before[index.data], 0x1234);

// r0 = -1, r1 = 1, r2 = 2. Wrap to byte addresses 0 and 1 with register
// offsets. Also exercise the highest byte and a full five-bit immediate.
const narrow = [
  issue(0x3801), issue(0x2101), issue(0x2202), issue(0x8813, 1, 0xa5eb),
  issue(0x2601), issue(0x07f6), issue(0x2e01), // CMP sets C and V
  issue(0x5443, 0), issue(0x5443), issue(0x5483),
  issue(0x7003), issue(0x77c3, 0), issue(0x77c3), issue(0x5243, 0), issue(0x5243)
];
const reads = [
  // Every response is an aligned halfword. Choose opposite signs per lane.
  [0x7804, 0x807f, 128], [0x7fc4, 0x807f, 127],
  [0x5c44, 0xff80, 128], [0x5c84, 0xff80, 255],
  [0x5644, 0x807f, 127], [0x5684, 0x807f, 0xffffff80],
  [0x5644, 0x7fff, 0xffffffff], [0x5684, 0x7fff, 127],
  [0x5a44, 0x8000, 0x8000], [0x5e44, 0x7fff, 0x7fff],
  [0x5e44, 0x8000, 0xffff8000], [0x5e44, 0xffff, 0xffffffff]
];
const readStart = narrow.length;
for (const [op, response] of reads) narrow.push(issue(op, 0, response ^ 0xffff), issue(op, 1, response));
// Cancel denied bytes on reset. Reject odd halfwords even when ready is low,
// then suppress a byte request while the alignment fault remains latched.
narrow.push(issue(0x7003, 0), issue(0x7003, 1, 0, 1), issue(0x7804, 0), issue(0x7804, 1, 0xffff, 1));
for (const bad of [0x5243, 0x5a44, 0x5e44])
  narrow.push(restart, issue(0x2101), issue(bad, 0), issue(0x7003), issue(0x7804));
const narrowTrace = trace(narrow).edges;
compare(narrow, narrowTrace);
assert.deepEqual(acceptedStores(narrowTrace), [
  [0, 0xebeb], [1, 0xebeb], [0xffffffff, 0xebeb], [30, 0xebeb], [0, 0xa5eb]
]);
for (const [i, [, , expected]] of reads.entries())
  assert.equal(narrowTrace[readStart + i * 2 + 1].after[index.r4], expected);

const stack = [
  // PC is halfword aligned here. SP subtracts 508 through zero and adds it back.
  issue(0x2001), issue(0xa0ff), issue(0xb0ff), issue(0xa9ff), issue(0xb07f),
  issue(0x2000), issue(0x3802), issue(high(2, 15, 0)), issue(0xa200),
  restart, issue(0x3801), issue(0x2181), issue(0x0609), issue(0x2705),
  issue(0x2203), issue(high(2, 14, 2)), issue(0xb001), issue(0x2801)
];
function listTransfer(op, halves) {
  return halves.flatMap((data, i) => [
    issue(i ? 0x8000 : op, 0, 0xbad), issue(i ? 0xde00 : op, 1, data)
  ]);
}
// Push r0, r1, r7 and LR across address zero. Clobber them and pop into
// the same low registers and PC. The saved return address is odd.
stack.push(...listTransfer(0xb583, Array(8).fill(0)));
stack.push(issue(0x2000), issue(0x2100), issue(0x2700), issue(high(2, 14, 0)));
stack.push(...listTransfer(0xbd83, [0xffff, 0xffff, 0, 0x8100, 5, 0, 3, 0]));
const returned = stack.length - 1;
// Reset after only one accepted store. A later POP reads that halfword.
stack.push(restart, issue(0x207b), issue(0xb005), issue(0xb405), restart, issue(0xb003));
stack.push(...listTransfer(0xbc02, [123, 0]));
const resumed = stack.length - 1;
// Reset also cancels the low half of a subsequent register in a list.
stack.push(restart, issue(0xbc03, 1, 3), issue(0xde00), restart, issue(0x2401));
for (const bad of [0xb400, 0xbc00, 0xb501, 0xbd01]) {
  stack.push(restart, issue(bad & 511 ? 0x2002 : 0x2000), issue(high(2, 13, 0)),
    issue(bad, 0), issue(0x2209));
}
const stackTrace = trace(stack).edges;
compare(stack, stackTrace);
assert.equal(stackTrace[1].after[index.r0], initial.pc + 1024);
assert.equal(stackTrace[3].after[index.r1], 512);
assert.equal(stackTrace[8].after[index.r2], 0);
assert.equal(stackTrace[returned].after[index.pc], 2);
assert.equal(stackTrace[returned].after[index.r13], 4);
assert.equal(stackTrace[resumed].after[index.r1], 123);
const stores = new Map();
for (const {before: values} of stackTrace) {
  if (!values[index.ready]) continue;
  const address = values[index.address];
  if (values[index.store]) stores.set(address, values[index.data]);
  if (values[index.load]) assert.equal(values[index.read_data], stores.get(address) ?? 0);
}
assert.equal(stores.size, 9);

const multiple = [
  // STMIA stores the original base when first in the list, otherwise
  // the final base. Both the bus address and writeback can wrap.
  issue(0x3804), issue(0x2105), issue(0x270a), issue(0x3a0c),
  ...listTransfer(0xc083, Array(6).fill(0)), // r0!, {r0,r1,r7}
  ...listTransfer(0xc285, Array(6).fill(0)), // r2!, {r0,r2,r7}
  // Load an odd value into the base first. The following two addresses
  // must still use the original, aligned base. Also load the base last.
  ...listTransfer(0xc883, [0xbeef, 0xdead, 0x5678, 0x1234, 4, 0]),
  ...listTransfer(0xcf81, [1, 2, 3, 4]),
  ...listTransfer(0xcb06, [5, 6, 7, 8]),
  // Replace a denied request. Cancel a store after the first half and
  // a load after the first register commits, then start a fresh transfer.
  restart, issue(0xc103, 0), issue(0x2042), issue(0xc103), restart,
  issue(0xc903, 1, 0x42), issue(0xde00), restart, issue(0x2601)
];
for (const bad of [0xc100, 0xc900, 0xc107, 0xc907]) {
  multiple.push(restart, issue(bad & 255 ? 0x2102 : 0x2100), issue(bad, 0), issue(0x2209));
}
const multipleTrace = trace(multiple).edges;
compare(multiple, multipleTrace);
assert.deepEqual(acceptedStores(multipleTrace), [
  [0xfffffffc, 0xfffc], [0xfffffffe, 0xffff], [0, 5], [2, 0], [4, 10], [6, 0],
  [0xfffffff4, 8], [0xfffffff6, 0], [0xfffffff8, 0], [0xfffffffa, 0], [0xfffffffc, 10], [0xfffffffe, 0],
  [0, 0x42]
]);

// Save the entire Wasm signal array after real instructions have seeded
// the registers. Restore it before each opcode so a fault cannot mask the next.
const even = [0x3802, 0x2101, 0x07c9, 0x22fe, 0x237e, 0x061b,
  0x2496, 0x0224, 0x252a, 0x2600, 0x27a0, 0x057f, 0x2901];
const odd = [...even, 0x3001, 0x3101, 0x3201, 0x3301, 0x3401, 0x3501, 0x3601, 0x3701, 0x2e02];
for (const program of [even, odd]) {
  init();
  const seed = {...initial};
  for (const op of program) tick(seed, issue(op));
  // Distinguish the high registers from their low aliases. Adding PC
  // preserves parity, so both valid BX targets and state faults are covered.
  for (let r = 8; r <= 14; ++r) {
    tick(seed, issue(high(2, r, r - 7)));
    tick(seed, issue(high(0, r, 15)));
  }
  const saved = after.slice();
  for (let op = 0; op < 65536; ++op) {
    after.set(saved);
    const state = {...seed};
    tick(state, issue(op, Number(program === even), op ^ 0x5a5a));
    while (state.pending) tick(state, issue(0xde00, 1, op));
    if (transfer(seed, op)) {
      after.set(saved);
      const other = {...seed};
      tick(other, issue(op, Number(program === odd), 0xffff));
      while (other.pending) tick(other, issue(0x8000, 1, 0x8765));
    }
  }
}

// Every single-register transfer must complete with aligned operands.
// Stall a narrow transfer or the high half of a word, changing the supplied
// opcode after the first half of a word has been accepted.
init();
const aligned = {...initial};
for (const op of [0x3804, 0x2104, 0x2201, 0x07d2, 0x23fc, 0x2496, 0x0224,
  0x252c, 0x2610, 0x27a0, 0x057f, high(2, 13, 0)]) tick(aligned, issue(op));
const alignedState = after.slice();
let words = 0, bytes = 0, halves = 0;
for (let op = 0x4800; op < 0xa000; ++op) {
  const bus = transfer(aligned, op);
  after.set(alignedState);
  const state = {...aligned};
  if (bus.word) {
    tick(state, issue(op, 1, op));
    assert.ok(state.pending);
    tick(state, issue(0x2203, 0, 0xbad));
    tick(state, issue(0xde00, 1, 0xabcd));
    ++words;
  } else {
    tick(state, issue(op, 0, 0x7fff));
    tick(state, issue(op, 1, 0x80fe));
    if (bus.byte) ++bytes;
    else ++halves;
  }
  assert.ok(!state.pending && !state.fault);
}
assert.deepEqual([words, bytes, halves], [11264, 5632, 5632]);

// Deny every half once and change the external instruction after acceptance.
const population = mask => mask.toString(2).split('1').length - 1;
function stalledList(op, mask) {
  after.set(alignedState);
  const state = {...aligned};
  if ((op & 0xfe00) === 0xb400) tick(state, issue(high(2, 13, 1)));
  tick(state, issue(0x2a01)); // CMP seeds C and V
  const count = population(mask);
  for (let half = 0; half < count * 2; ++half) {
    tick(state, issue(half ? 0x6000 : op, 0, 0xdead));
    tick(state, issue(half ? 0xde00 : op, 1, half & 1 ? 0x8000 + half : mask + half));
  }
  assert.ok(!state.pending && !state.fault);
  return state;
}

// Start at +4 for PUSH and -4 for POP, so multi-register lists cross zero.
for (const pop of [false, true]) {
  for (let mask = 1; mask < 512; ++mask) {
    const state = stalledList((pop ? 0xbc00 : 0xb400) | mask, mask);
    assert.equal(state.r13, ((pop ? -4 : 4) + population(mask) * (pop ? 4 : -4)) >>> 0);
  }
}

// All eight base registers, 255 nonempty lists and both directions.
for (let op = 0xc000; op < 0xd000; ++op) {
  const mask = op & 255;
  if (!mask) continue;
  const rb = reg(op >> 8), bit = 1 << ((op >> 8) & 7);
  const state = stalledList(op, mask);
  if ((op & 0x800) && (mask & bit)) {
    const low = 2 * population(mask & (bit - 1));
    assert.equal(state[rb], (0x8001 + low) * 65536 + mask + low);
  } else assert.equal(state[rb], (aligned[rb] + 4 * population(mask)) >>> 0);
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
console.log('Passed Thumb flags, calls, 1,022 stack lists, 4,080 STMIA/LDMIA lists, 22,528 single transfers and all 65,536 encodings in two states.');
