// Check the standalone BGR555 arithmetic and the sampled LCD picture.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
function machine(board, rom) {
  const args = ['trace', board, '--edges', '1'];
  if (rom) args.push('--rom', rom);
  const {nodes} = readTrace(execFileSync(cli, args));
  const id = Object.fromEntries(nodes.map((n, i) => [n.name, i]));
  const module = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
  const {memory, init, step, stepHeld} = new WebAssembly.Instance(module).exports;
  const stride = signalSlots(nodes.length);
  const after = new Uint32Array(memory.buffer, 0, nodes.length);
  const before = new Uint32Array(memory.buffer, stride * 4, nodes.length);
  if (rom) new Uint8Array(memory.buffer, stride * 8, 65536).set(readFileSync(rom));
  init();
  return {after, before, id, step, stepHeld};
}

function blend(first, second, a, b) {
  let color = 0;
  for (let shift = 0; shift <= 10; shift += 5) {
    const x = (first >> shift) & 31, y = (second >> shift) & 31;
    const sum = x * Math.min(a, 16) + y * Math.min(b, 16);
    color |= Math.min(31, Math.floor(sum / 16)) << shift;
  }
  return color;
}

const dir = mkdtempSync(join(tmpdir(), 'fabrica-blend-'));
try {
  copyFileSync(new URL('../library/video/blend.fab', import.meta.url), join(dir, 'blend.fab'));
  const board = join(dir, 'board.fab');
  writeFileSync(board, [
    'use blend.fab as video', 'first 15 input', 'second 15 input', 'alpha 16 input',
    'instance mix video.GbaAlphaBlend first second alpha', 'color 15 buf mix.color'
  ].join('\n'));
  const {after, id, step} = machine(board);
  // Three distinct permutations exercise every channel pair independently.
  // Set reserved BLDALPHA bits so that they cannot silently affect the result.
  for (let x = 0; x < 32; ++x) {
    const first = x | ((31 - x) << 5) | (((3 * x + 5) & 31) << 10);
    after[id.first] = first;
    for (let y = 0; y < 32; ++y) {
      const second = y | (((y + 17) & 31) << 5) | (((7 * y + 1) & 31) << 10);
      after[id.second] = second;
      for (let a = 0; a < 32; ++a) {
        for (let b = 0; b < 32; ++b) {
          after[id.alpha] = a | (b << 8) | 0xe0e0;
          step();
          assert.equal(after[id['mix.eva']], Math.min(a, 16));
          assert.equal(after[id['mix.evb']], Math.min(b, 16));
          assert.equal(after[id.color], blend(first, second, a, b));
        }
      }
    }
  }
} finally {
  rmSync(dir, {recursive: true, force: true});
}

const path = 'samples/framebuffer/lake.rom';
const lake = readFileSync(path);
const {id, before, after, step, stepHeld} = machine('samples/blend/board.fab', path);
const frame = 280896;
let center = 120, bright = false;
function scan(left, right, action) {
  assert.equal(after[id.position], center + 16);
  assert.equal(after[id.bright], Number(bright));
  let pixels = 0;
  for (let t = 0; t < frame; ++t) {
    // Pulse the controls for the final edge only. They affect the next image.
    if (t === 0 || t === frame - 1) {
      after[id.left] = t ? left : 0;
      after[id.right] = t ? right : 0;
      after[id.action] = t ? action : 0;
      step();
    } else stepHeld();
    if (!before[id['lcd.pixel']]) continue;
    const x = pixels % 240, y = Math.floor(pixels / 240);
    assert.equal(t, y * 1232 + x * 4 + 3);
    const i = lake[y * 256 + x];
    const day = lake[0xfc00 + i] | (lake[0xfd00 + i] << 8);
    const dusk = lake[0xfe00 + i] | (lake[0xff00 + i] << 8);
    const b = bright ? 31 : Math.max(0, Math.min(16, Math.floor((x + 16 - center) / 2)));
    const a = bright ? 31 : 16 - b;
    assert.equal(before[id.day], day);
    assert.equal(before[id.dusk], dusk);
    assert.equal(before[id.alpha], a | (b << 8));
    assert.equal(before[id.color], blend(day, dusk, a, b));
    ++pixels;
  }
  assert.equal(pixels, 38400);
  center = Math.min(256, Math.max(-16, center + 8 * (right - left)));
  bright = Boolean(action);
}

scan(1, 1, 0); // both directions cancel
scan(1, 0, 0);
scan(1, 0, 1); // movement and saturation latch together
scan(0, 0, 0);
while (center > -16) scan(1, 0, 0);
scan(1, 0, 0);
scan(0, 0, 1);
after[id.reset] = 1;
step();
assert.equal(before[id['lcd.pixel']], 0);
after[id.reset] = 0;
center = 120;
bright = false;
while (center < 256) scan(0, 1, 0);
scan(0, 1, 0);
scan(0, 0, 0);
console.log('Passed 1,048,576 blend combinations, frame-latched controls, reset and both wipe limits.');
