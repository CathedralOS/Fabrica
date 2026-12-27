// Compare the interrupt firmware with the polling cartridge. Changing the
// raster handler's instruction count must move the split on the screen.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {readTrace, signalSlots} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
function board(sample) {
  const base = 'samples/' + sample, file = base + '/board.fab';
  const media = readFileSync(base + '/program.rom');
  const wasm = new WebAssembly.Module(execFileSync(cli, ['wasm', file]));
  const {memory, init, step} = new WebAssembly.Instance(wasm).exports;
  const {nodes, edges} = readTrace(execFileSync(cli,
    ['trace', file, '--rom', base + '/program.rom', '--edges', '512']));
  const index = Object.fromEntries(nodes.map((n, i) => [n.name, i]));
  const stride = signalSlots(nodes.length);
  const words = new Uint32Array(memory.buffer);
  const rom = new Uint8Array(memory.buffer, stride * 8, 65536);
  rom.set(media);
  init();
  for (const row of edges) {
    step();
    for (let i = 0; i < nodes.length; ++i) {
      assert.equal(words[i], row.after[i]);
      assert.equal(words[i + stride], row.before[i]);
    }
  }
  init();
  return {rom, init, step, index, words, before: name => words[stride + index[name]]};
}

const irq = board('interrupts'), poll = board('tiles');
assert.deepEqual(irq.rom.slice(1024, 6144), poll.rom.slice(1024, 6144));
const b = irq.before;
const hex = n => n.toString(16).toUpperCase().padStart(2, '0');
// Pan through every coordinate. Hold X for alternate groups of frames.
// After the wrap, exercise all 32 button masks and suppress some requests.
for (let frame = 0; frame < 292; ++frame) {
  const buttons = frame < 260 ? 6 | (frame & 16) : frame - 260;
  const hide = frame >= 260 && frame % 3 === 0;
  for (const cpu of [irq, poll]) {
    ['left', 'right', 'up', 'down', 'action'].forEach((key, i) => {
      cpu.words[cpu.index[key]] = buttons >> i & 1;
    });
  }
  irq.words[irq.index.hide] = Number(hide);
  let text;
  for (let i = 0; i < 256; ++i) {
    irq.step();
    poll.step();
    const raster = i === 188 && !hide;
    const frameStart = i === 0 && frame > 0;
    assert.equal(b('irq.ack0'), Number(raster));
    assert.equal(b('irq.ack1'), Number(frameStart));
    assert.equal(b('cpu.accept'), Number(raster || frameStart));
    if (raster || frameStart) {
      assert.equal(b('cpu.sleeping'), 1);
      assert.equal(b('cpu.pc'), 4);
      assert.equal(b('irq.vector'), raster ? 0x70 : 0x80);
    }
    if (i === 0) {
      for (const key of ['scan.active_map', 'scan.active_x', 'scan.active_y'])
        assert.equal(b(key), poll.before(key));
      text = 'X:' + hex(b('scan.active_x')) + 'Y:' + hex(b('scan.active_y'));
    }
    assert.equal(b('scan.pixels'), poll.before('scan.pixels'));
    const strip = i >= 192 && !hide;
    assert.equal(b('strip'), Number(strip));
    if (strip) {
      const ascii = text.charCodeAt(i % 8);
      assert.equal(b('status.character'), ascii);
      assert.equal(b('pixels'), irq.rom[6144 + ascii * 8 + ((i - 192) >> 3)]);
    } else assert.equal(b('pixels'), b('scan.pixels'));
    if (i === 191 && !hide) {
      assert.equal(b('cpu.write'), 1);
      assert.equal(b('cpu.x'), 0xf5);
      assert.equal(b('cpu.a'), 1);
    }
    if (frame && i === 3) {
      assert.equal(b('cpu.write'), 1);
      assert.equal(b('cpu.x'), 0xf4);
      assert.equal(irq.words[irq.index['io.pending']], 0);
    }
  }
}

// Inserting NOP before STORE moves the first status byte one edge late.
// Removing the STORE altogether leaves the full map visible.
for (const [code, start] of [[[0, 0, 8, 0, 18, 0], 193], [[18, 0], 256]]) {
  irq.rom.set(code, 0x74);
  irq.init();
  for (let i = 0; i < 256; ++i) {
    irq.step();
    assert.equal(b('strip'), Number(i >= start));
  }
}
// Keep the first handler busy for thirty increments, past the frame
// request on edge 255. The pending frame must wait through all of RETI.
irq.rom.set([2, 226, 6, 0, 11, 0x78, 9, 0x72, 18, 0], 0x70);
irq.init();
for (let i = 0; i <= 282; ++i) {
  irq.step();
  if (i < 256) continue;
  assert.equal(b('irq.pending1'), 1);
  assert.equal(b('cpu.handling'), Number(i < 282));
  assert.equal(b('cpu.accept'), Number(i === 282));
}
assert.equal(irq.words[irq.index['cpu.pc']], 0x80);
assert.equal(irq.words[irq.index['cpu.saved_pc']], 4);
assert.equal(irq.words[irq.index['irq.pending1']], 0);

console.log('Passed interrupt timing, 292 frames against polling, coordinate glyphs and cartridge-controlled split.');
