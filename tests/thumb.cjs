// Drive the viewer's action and direction keys and inspect both pictures. No host
// code switches images or populates VRAM during the run.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {execFileSync} = require('node:child_process');
const {chromium} = require('playwright');
const {readTrace, embedded, encodeTrace} = require('./wire.cjs');

const cli = process.argv[2] || 'build/omega-program';
const live = readFileSync(process.argv[3] || 'build/thumb.html', 'utf8');
const playback = readFileSync(process.argv[4] || 'build/thumb_key.html', 'utf8');
const bytes = embedded(playback, 'trace');
const {nodes, words, pixels, edges} = readTrace(bytes);
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
const rom = readFileSync('samples/thumb/program.rom');
function image(offset) {
  const result = [];
  for (let i = offset; i + 3 < rom.length; i += 4) {
    const count = rom.readUInt16LE(i);
    if (!count) {
      assert.equal(result.length, 38400);
      return {picture: result, end: 0x08000000 + i};
    }
    assert(result.length + count <= 38400);
    result.push(...Array(count).fill(rom.readUInt16LE(i + 2)));
  }
  assert.fail('Missing end of picture');
}
const {picture: splash, end: splashEnd} = image(0x100);
const {picture: rocket, end: rocketEnd} = image(0x8100);
const grayscale = splash.map(pixel => ((pixel >> 5) & 31) * 0x421);
const stack = pointer => [pointer & 0xffff, pointer >>> 16, 0x001b, 0x0800];
assert.deepEqual(pixels, splash);
assert.deepEqual(words.slice(0, 38400), splash);
assert.equal(words.length, 65536 + 16384);
assert.deepEqual(words.slice(65536, 65539), [0xa55a, 0x5aa5, 0]);
assert.deepEqual(words.slice(-6, -2), stack(splashEnd));
assert.deepEqual(words.slice(-2), [0x5aa5, 0xa55a]);
const key = edges.find(row => row.before[id.action] && row.before[id['cpu.load']] && row.before[id.at_keys]);
assert.equal(key.edge, 478018);
assert.equal(key.before[id['cpu.pc']], 0x08000030);
assert.equal(key.before[id.right], 1);
assert.equal(key.before[id['cpu.byte']], 1);
assert.equal(key.before[id.read_data], 0x3ee);
assert.equal(key.after[id['cpu.r4']], 0xee);

// Follow the cartridge listing in order. Word transfers hold the PC
// through their first beat, and branches change it on the final beat.
let cursor = edges.indexOf(key) + 1;
function instruction(offset, next = offset + 2) {
  while (cursor < edges.length) {
    const {before} = edges[cursor];
    if (!before[id.stall] && before[id['cpu.pc']] === 0x08000000 + offset) break;
    cursor++;
  }
  assert.ok(cursor < edges.length, 'missing cartridge instruction at ' + offset.toString(16));
  const row = edges[cursor++];
  assert.equal(row.after[id['cpu.pc']], 0x08000000 + next, 'PC after edge ' + row.edge);
  return row;
}

// TST sets Z without losing the direction bit needed by the drawing loop.
const test = instruction(0x32);
assert.equal(test.after[id['cpu.z']], 1);
assert.equal(test.after[id['cpu.r4']], 0xee);
assert.equal(instruction(0x38).after[id['cpu.r6']], 0x8000);
assert.equal(instruction(0x40).after[id['cpu.r7']], 0x421);

// Every word load commits the destination only on its high half.
function loadWord(offset, address, register, value, next = offset + 2) {
  const low = instruction(offset, offset), high = instruction(offset, next);
  assert.equal(high.edge, low.edge + 1);
  for (const [beat, {before}] of [low, high].entries()) {
    assert.equal(before[id['cpu.load']], 1);
    assert.equal(before[id['cpu.second']], beat);
    assert.equal(before[id['cpu.address']], address + 2 * beat);
    assert.equal(before[id.read_data], (value >>> (16 * beat)) & 0xffff);
  }
  assert.equal(low.after[id[register]], low.before[id[register]]);
  assert.equal(high.after[id[register]], value);
  return [low, high];
}

// ADR addresses the literal pool. LDMIA loads both pointers before
// advancing r1 by eight and passing the updated r2 to the run decoder.
const adr = instruction(0x04);
assert.equal(adr.after[id['cpu.r1']], 0x0800008c);
const loads = [
  ...loadWord(0x06, 0x0800008c, 'cpu.r2', 0x08000100, 0x06),
  ...loadWord(0x06, 0x08000090, 'cpu.r3', 0x06000000)
];
for (const [i, {edge, before, after}] of loads.entries()) {
  assert.equal(edge, adr.edge + i + 1);
  assert.equal(before[id['cpu.r1']], 0x0800008c);
  assert.equal(after[id['cpu.r1']], i === 3 ? 0x08000094 : 0x0800008c);
  assert.equal(after[id['cpu.r2']], i === 0 ? adr.after[id['cpu.r2']] : 0x08000100);
  assert.equal(after[id['cpu.r3']], i < 3 ? adr.after[id['cpu.r3']] : 0x06000000);
}
assert.equal(instruction(0x08).after[id['cpu.r2']], 0x08008100);
loadWord(0x0a, 0x08008100, 'cpu.r4', 0x679f0001);

// PUSH saves the next run pointer and the outer link. Each POP read
// waits one clock for synchronous work RAM. The destination changes
// only after its high half is accepted. SP waits for the entire list.
function stackTransfer(pop) {
  const pc = pop ? 0x80 : 0x4e, target = pop ? 0x1a : 0x50;
  const start = pop ? 0x03007ff4 : 0x03007ffc;
  const finish = pop ? 0x03007ffc : 0x03007ff4;
  const pointer = 0x08008104, data = stack(pointer);
  const clocks = pop ? 8 : 4;
  let first;
  for (let cycle = 0; cycle < clocks; cycle++) {
    const beat = pop ? Math.floor(cycle / 2) : cycle;
    const ready = !pop || cycle % 2 === 1;
    const last = cycle === clocks - 1;
    const row = instruction(pc, last ? target : pc);
    first ??= row;
    assert.equal(row.edge, (pop ? 478072 : 478048) + cycle);
    const {before, after} = row;
    assert.equal(before[id['cpu.address']], 0x03007ff4 + 2 * beat);
    assert.equal(before[id['cpu.second']], beat % 2);
    assert.equal(before[id['cpu.r13']], start);
    assert.equal(after[id['cpu.r13']], last ? finish : start);
    assert.equal(before[id.ready], +ready);
    assert.equal(before[id['cpu.load']], +pop);
    assert.equal(before[id['cpu.store']], +!pop);
    assert.equal(before[id['work.write']], +!pop);
    if (ready) assert.equal(before[id[pop ? 'read_data' : 'cpu.data']], data[beat]);
    if (pop) {
      const scratch = first.before[id['cpu.r2']];
      if (!cycle) assert.notEqual(scratch, pointer);
      assert.equal(before[id['cpu.r2']], cycle < 4 ? scratch : pointer);
      assert.equal(after[id['cpu.r2']], cycle < 3 ? scratch : pointer);
    }
  }
}

// The grayscale call reuses LR while the outer link is in work RAM.
assert.equal(instruction(0x16).after[id['cpu.r14']], 0x0800001a);
assert.equal(instruction(0x18, 0x4e).after[id['cpu.r14']], 0x0800001b);
stackTransfer(false);
assert.equal(instruction(0x54).after[id['cpu.r14']], 0x08000058);
assert.equal(instruction(0x56, 0x82).after[id['cpu.r14']], 0x08000059);
const multiply = instruction(0x86);
assert.equal(multiply.before[id['cpu.r5']], 0x1c);
assert.equal(multiply.after[id['cpu.r5']], 0x739c);
assert.equal(instruction(0x88, 0x58).before[id['cpu.r14']], 0x08000059);

// A single-pixel run is followed by a run starting on an odd pixel.
// STRH aligns the next STMIA. The bus then stalls between r1 and r5.
const stores = edges.filter(row => row.before[id.write]);
assert.ok(stores.length >= 6);
assert.equal(instruction(0x7c).edge, stores[0].edge);
stackTransfer(true);
loadWord(0x0a, 0x08008104, 'cpu.r4', rom.readUInt32LE(0x8104));
assert.equal(instruction(0x5c).edge, stores[1].edge);
assert.deepEqual(stores.slice(0, 6).map(row => row.edge), [478070, 478104, 478113, 478114, 478118, 478119]);
assert.equal(stores[2].before[id.pc], 0x6e);
const waiting = stores[4].before;
for (let edge = stores[3].edge + 1; edge < stores[4].edge; edge++) {
  const {before, after} = edges[edge - edges[0].edge];
  assert.equal(before[id.stall], 1);
  assert.equal(before[id.write], 0);
  assert.equal(before[id['cpu.store']], 1);
  for (const name of ['cpu.pc', 'cpu.address', 'cpu.data', 'cpu.second', 'cpu.r1', 'cpu.r3', 'cpu.r5']) {
    assert.equal(before[id[name]], waiting[id[name]], name + ' before edge ' + edge);
    assert.equal(after[id[name]], waiting[id[name]], name + ' after edge ' + edge);
  }
}

// STRH leaves r3 untouched. Both STMIA forms advance r3 exactly once,
// when the high half of the final register reaches the display bank.
let beat = 0;
for (const [i, {before, after}] of stores.entries()) {
  const pc = before[id.pc];
  const count = {0x5c: 1, 0x6e: 4, 0x78: 2, 0x7c: 1}[pc];
  assert.ok(count, 'unexpected pixel store at ' + pc.toString(16));
  if (beat) assert.equal(pc, stores[i - 1].before[id.pc]);
  const last = beat === count - 1;
  const base = 0x06000000 + 2 * (i - beat);
  const color = ((rocket[i] >> 5) & 31) * 0x421;
  assert.equal(before[id['cpu.r3']], base);
  assert.equal(after[id['cpu.r3']], last && count > 1 ? base + 2 * count : base);
  assert.equal(after[id.pc], last ? pc + 2 : pc);
  if (count === 4) assert.equal(before[id['cpu.r1']], color * 0x10001);
  if (count > 1) assert.equal(before[id['cpu.r5']], color * 0x10001);
  assert.equal(before[id['cpu.second']], beat % 2);
  assert.equal(before[id['cpu.address']], 0x06000000 + 2 * i);
  assert.equal(before[id.address], i);
  assert.equal(before[id.color], color);
  beat = last ? 0 : beat + 1;
}
assert.ok(stores.some(row => row.before[id.pc] === 0x78));

async function panel(page, expected) {
  const actual = await page.locator('#framebuffer').evaluate(c => {
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    return Array.from({length: data.length / 4}, (_, i) =>
      (data[4*i] >> 3) | ((data[4*i+1] >> 3) << 5) | ((data[4*i+2] >> 3) << 10));
  });
  assert.deepEqual(actual, expected);
}
async function save(page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  return readFileSync(await download.path());
}

async function checkByteAccess(page, startup) {
  // Both STRBs read the old word first. Each signed load also waits
  // one clock, then selects its lane and extends the sign into r3.
  for (const [edge, offset, byte, load] of [
    [33, 5, 1, 0], [36, 4, 1, 0], [38, 5, 1, 1], [43, 4, 0, 1]
  ]) {
    for (const ready of [0, 1]) {
      const {before, after} = startup[edge - 1 + ready];
      assert.equal(before[id['cpu.address']], 0x03000000 + offset);
      assert.equal(before[id['work.index']], 2);
      assert.equal(before[id['cpu.byte']], byte);
      assert.equal(before[id['cpu.load']], load);
      assert.equal(before[id['cpu.store']], 1 - load);
      assert.equal(before[id.ready], ready);
      assert.equal(before[id['work.write']], load ? 0 : ready);
      assert.equal(after[id.pc], before[id.pc] + 2 * ready);
      if (!ready) assert.equal(after[id['cpu.r3']], before[id['cpu.r3']]);
    }
  }
  assert.equal(startup[33].before[id['cpu.data']], 0x8080);
  assert.equal(startup[33].before[id['work_data.merged']], 0x8000);
  assert.equal(startup[36].before[id['cpu.data']], 0x7f7f);
  assert.equal(startup[36].before[id['work_data.merged']], 0x807f);
  for (const edge of [38, 43]) assert.equal(startup[edge].before[id.read_data], 0x807f);
  assert.equal(startup[38].after[id['cpu.r3']], 0xffffff80);
  assert.equal(startup[43].after[id['cpu.r3']], 0xffff807f);
  assert.equal(startup[49].before[id['cpu.byte']], 0);
  assert.equal(startup[49].before[id['work.write']], 1);
  assert.equal(startup[49].before[id['work_data.merged']], 0);

  // Run the embedded engine to the first byte access. Inspect both
  // phases of each write independently of the downloaded trace.
  await page.click('#breakpoint');
  await page.fill('#bpSignal', 'cpu.byte');
  await page.selectOption('#bpPhase', 'before');
  await page.selectOption('#bpKind', 'rise');
  await page.click('#bpSet');
  await page.click('#play');
  await page.waitForFunction(() => document.getElementById('cursor').textContent === '32');
  await page.click('#ram');
  await page.selectOption('#bank', {label: 'work.value'});
  const word = () => page.textContent('[data-address="2"] output');
  let current = 32;
  for (const [edge, before, after] of [
    [33, '0x0000', '0x8000'], [36, '0x8000', '0x807F'], [49, '0x807F', '0x0000']
  ]) {
    for (; current < edge; current++) await page.click('#next');
    assert.equal(await page.textContent('#cursor'), String(edge));
    await page.click('#before');
    assert.equal(await word(), before);
    await page.click('#after');
    assert.equal(await word(), after);
  }
  await page.click('#display');
}

async function check(page) {
  await page.setContent(playback);
  await panel(page, splash);
  // Inspect the partial store using the same breakpoint as the sample guide.
  await page.click('#breakpoint');
  await page.fill('#bpSignal', 'stall');
  await page.selectOption('#bpPhase', 'before');
  await page.selectOption('#bpKind', 'rise');
  await page.click('#bpSet');
  await page.click('#bpNext');
  assert.equal(await page.textContent('#cursor'), String(stores[3].edge + 1));
  await page.click('#ram');
  const word = async i => Number(await page.textContent('[data-address="' + i + '"] output'));
  const group = () => Promise.all([2, 3, 4, 5].map(word));
  const pointer = async () => Number(await page.textContent('#signal' + id['cpu.r3'] + ' output'));
  for (let i = 0; i < 3; i++) {
    assert.deepEqual(await group(), [0x421, 0x421, splash[4], splash[5]]);
    assert.equal(await pointer(), 0x06000004);
    await page.click('#next');
  }
  assert.equal(await page.textContent('#memPhase'), 'Before edge ' + stores[4].edge);
  assert.deepEqual(await group(), [0x421, 0x421, splash[4], splash[5]]);
  await page.click('#after');
  assert.deepEqual(await group(), [0x421, 0x421, 0x421, splash[5]]);
  assert.equal(await pointer(), 0x06000004);
  await page.click('#next');
  assert.deepEqual(await group(), Array(4).fill(0x421));
  assert.equal(await pointer(), 0x0600000c);
  await page.selectOption('#bank', {label: 'work.value'});
  assert.equal(await page.textContent('#memSize'), '16384 × 16 bit');
  await page.fill('#address', '16383');
  await page.press('#address', 'Enter');
  const stackWords = () => Promise.all([0x3ffa, 0x3ffb, 0x3ffc, 0x3ffd].map(word));
  assert.deepEqual(await stackWords(), stack(0x08008108));
  assert.equal(await word(16382), 0x5aa5);
  assert.equal(await word(16383), 0xa55a);
  await page.click('#first');
  assert.deepEqual(await stackWords(), stack(splashEnd));
  await page.click('#display');
  await page.click('#last');
  // The CPU has written part of the rocket, but sampling is disabled.
  await panel(page, splash);
  assert.ok((await save(page)).equals(bytes));
  await page.goto('about:blank');
  await page.setContent(live);
  const startup = embedded(live, 'trace');
  assert.ok(startup.equals(execFileSync(cli, ['trace', 'samples/thumb/board.fab',
    '--rom', 'samples/thumb/program.rom', '--raster', 'screen.color', 'screen.dot', 'screen.line',
    'sample', '240', '160', '--edges', '256'], {maxBuffer: startup.length})));
  await page.click('#startLive');
  assert.equal(await page.inputValue('#liveRate'), '0');
  await checkByteAccess(page, readTrace(startup).edges);
  await page.click('#breakpoint');
  await page.fill('#bpSignal', 'screen.vblank');
  await page.selectOption('#bpPhase', 'after');
  await page.selectOption('#bpKind', 'rise');
  await page.click('#bpSet');

  async function vblank(number, expected, keys = 0x3ff) {
    await page.click('#play');
    await page.waitForFunction(target => Number(document.getElementById('cursor').textContent) === target,
      197119 + (number - 1) * 280896, {timeout: 120000});
    assert.equal(Number(await page.textContent('#signal' + id.keys + ' output')), keys);
    await panel(page, expected);
  }
  await vblank(1, Array(38400).fill(0));
  await vblank(2, splash);
  await page.keyboard.down('x');
  await vblank(3, splash, 0x3fe);
  await page.keyboard.up('x');
  await vblank(4, rocket);
  const saved = await save(page);
  const capture = readTrace(saved);
  assert.ok(saved.equals(encodeTrace(capture)));
  assert.deepEqual(capture.words.slice(0, 38400), rocket);
  const work = words.slice(65536);
  work.splice(0x3ffa, 4, ...stack(rocketEnd));
  assert.deepEqual(capture.words.slice(65536), work);
  assert.equal(capture.edges.at(-1).after[id['cpu.fault']], 0);

  // D and X drive active-low bits 4 and 0. The previous frame stays
  // visible during the redraw, and the new scan outlasts the key press.
  await page.keyboard.down('d');
  await page.keyboard.down('x');
  await vblank(5, rocket, 0x3ee);
  await page.keyboard.up('x');
  await page.keyboard.up('d');
  await vblank(6, grayscale);
  await page.click('#exitLive');
  await page.setInputFiles('#file', {name: 'rocket.ftrace', mimeType: 'application/octet-stream', buffer: saved});
  await page.waitForFunction(n => document.getElementById('cursor').textContent === String(n),
    capture.edges[0].edge);
  await page.click('#last');
  await panel(page, rocket);
}

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 900}});
    const errors = [];
    page.on('pageerror', error => errors.push(error));
    page.setDefaultTimeout(30000);
    await check(page);
    assert.deepEqual(errors, []);
    console.log('Passed live Thumb boot, X color and D+X grayscale redraws, display gating, save and reimport.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
