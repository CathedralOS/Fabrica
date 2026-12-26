// Test placement and composition independently, without a sprite cartridge.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readTrace} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';

// Plot the eight source pixels individually in screen coordinates.
function place({destination, x, y, enable, shape, ink}) {
  const dy = (Math.floor(destination / 8) + 32 - y) % 32;
  let mask = 0, pixels = 0;
  if (enable && dy < 8) {
    for (let i = 0; i < 8; ++i) {
      const sx = (x + i) % 64;
      if (Math.floor(sx / 8) !== destination % 8 || !(shape & (128 >> i))) continue;
      const bit = 128 >> (sx % 8);
      mask |= bit;
      if (ink & (128 >> i)) pixels |= bit;
    }
  }
  return {row: dy % 8, mask, pixels};
}

function compose({background, mask_a, pixels_a, mask_b, pixels_b, front_a}) {
  let result = 0, collision = 0;
  for (let bit = 1; bit <= 128; bit *= 2) {
    const a = mask_a & bit, b = mask_b & bit;
    if (a && b) collision = 1;
    let color = background;
    if (a && (front_a || !b)) color = pixels_a;
    else if (b) color = pixels_b;
    result |= color & bit;
  }
  return {result, collision};
}

const pins = {
  destination: 255, x: 56, y: 31, enable: 1, shape: 0xb7, ink: 0x69,
  background: 0x55, mask_a: 0xf0, pixels_a: 0, mask_b: 0x3c, pixels_b: 0xff, front_a: 0
};
const vectors = [];
for (let i = 0; i < 8; ++i) {
  // First byte on the bottom row and the spill byte on the top row.
  vectors.push({...pins, x: 56 + i}, {...pins, x: 56 + i, destination: 0, front_a: 1});
}
vectors.push(
  {...pins, destination: 55, ink: 0, pixels_b: 0}, // last covered row, opaque black
  {...pins, destination: 63, mask_a: 0, pixels_a: 255}, // one row too far
  {...pins, destination: 7, enable: 0, mask_b: 0, pixels_b: 255},
  {...pins, destination: 254, mask_a: 0, mask_b: 0},
  {...pins, shape: 0, ink: 255, mask_a: 0x81, mask_b: 0x7e}
);

const dir = mkdtempSync(join(tmpdir(), 'fabrica-sprite-'));
try {
  copyFileSync(new URL('../library/video/sprite.fab', import.meta.url), join(dir, 'sprite.fab'));
  const board = join(dir, 'board.fab');
  writeFileSync(board, [
    'use sprite.fab as video',
    'destination 8 input', 'x 6 input', 'y 5 input', 'enable 1 input', 'shape 8 input', 'ink 8 input',
    'background 8 input', 'mask_a 8 input', 'pixels_a 8 input',
    'mask_b 8 input', 'pixels_b 8 input', 'front_a 1 input',
    'instance sprite video.Sprite8x8 destination x y enable shape ink',
    'instance pair video.SpritePair background mask_a pixels_a mask_b pixels_b front_a',
    'row 3 buf sprite.row', 'mask 8 buf sprite.mask', 'pixels 8 buf sprite.pixels',
    'result 8 buf pair.pixels', 'collision 1 buf pair.collision'
  ].join('\n'));

  const args = ['trace', board, '--edges', String(vectors.length)];
  vectors.forEach((input, i) => {
    for (const [name, value] of Object.entries(input))
      if (value !== vectors[i - 1]?.[name]) args.push('--set', String(i), name, String(value));
  });
  const {nodes, edges} = readTrace(execFileSync(cli, args));
  const index = Object.fromEntries(nodes.map((n, i) => [n.name, i]));
  function check(values, input) {
    const {row, mask, pixels} = place(input);
    const {result, collision} = compose(input);
    assert.equal(values[index.row], row);
    assert.equal(values[index.mask], mask);
    assert.equal(values[index.pixels], pixels);
    assert.equal(values[index.result], result);
    assert.equal(values[index.collision], collision);
  }
  assert.equal(edges.length, vectors.length);
  for (const {edge, before, after} of edges) {
    check(before, vectors[edge]);
    check(after, vectors[edge]);
  }

  const wasm = new WebAssembly.Module(execFileSync(cli, ['wasm', board]));
  const {memory, init, step} = new WebAssembly.Instance(wasm).exports;
  const values = new Uint32Array(memory.buffer);
  init();
  function run(input) {
    for (const name in input) values[index[name]] = input[name];
    step();
    check(values, input);
  }
  for (const input of vectors) run(input);

  // Scan the entire display for every possible origin.
  for (let x = 0; x < 64; ++x) {
    for (let y = 0; y < 32; ++y) {
      const input = {...pins, x, y, shape: 255, ink: 0x93};
      for (let i = 0; i < 256; ++i) {
        input.destination = i;
        run(input);
      }
    }
  }
  // Opposite colors make priority observable at every overlap. Deliberately
  // include stray bits to test that each layer respects its own opacity.
  for (let mask_a = 0; mask_a < 256; ++mask_a) {
    for (let mask_b = 0; mask_b < 256; ++mask_b) {
      const input = {...pins, mask_a, mask_b, pixels_a: 0xa5, pixels_b: 0x5a};
      run(input);
      input.front_a = 1;
      run(input);
    }
  }
  // Supply a sequence of scans without relying on particular artwork.
  copyFileSync(new URL('../library/video/collision.fab', import.meta.url), join(dir, 'collision.fab'));
  const ports = ['reset', 'write', 'boundary', 'collision', 'accept'];
  writeFileSync(board, [
    'use collision.fab as detection', ...ports.map(name => name + ' 1 input'),
    'instance detect detection.FrameCollision ' + ports.join(' '), 'hit 1 buf detect.hit'
  ].join('\n'));
  const scans = [
    // reset, write, boundary, overlap, accept, expected hit after the edge
    [0, 1, 1, 1, 1, 1], // first overlap on the last byte
    [0, 0, 0, 1, 1, 1], // held output, ignored overlap
    [0, 1, 1, 0, 1, 0],
    [0, 1, 0, 1, 1, 0], // early overlap
    [0, 1, 1, 0, 1, 1],
    [0, 1, 0, 1, 1, 1],
    [0, 1, 1, 1, 0, 0], // stale scan
    [0, 1, 1, 0, 1, 0],
    [0, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 0], // reset beats final overlap
    [0, 1, 1, 0, 1, 0]
  ];
  const drives = scans.flatMap((row, edge) =>
    ports.flatMap((name, i) => ['--set', String(edge), name, String(row[i])]));
  const scan = readTrace(execFileSync(cli, ['trace', board, '--edges', String(scans.length), ...drives]));
  assert.deepEqual(scan.edges.map(row => row.after.at(-1)), scans.map(row => row[5]));
  console.log('Passed 2,048 sprite positions, 65,536 mask pairs in both orders and frame collision timing.');
} finally {
  rmSync(dir, {recursive: true, force: true});
}
