// Run after make demo, or supply a CLI binary and a handheld HTML export.
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {chromium} = require('playwright');
const {embedded, encodeTrace, readTrace} = require('./wire.cjs');

const binary = process.argv[2] || 'build/omega-program';
const html = readFileSync(process.argv[3] || 'build/handheld.html', 'utf8');
const samples = join(__dirname, '../samples');
const rom = join(samples, 'handheld/program.rom');
const heart = [...readFileSync(rom).subarray(42, 74)];
const inverted = heart.map(byte => byte ^ 255);
const button = readTrace(embedded(html, 'trace')).nodes.findIndex(n => n.name === 'button');

function reference(count, drives, from = 0) {
  const args = ['trace', join(samples, 'handheld/board.fab'), '--rom', rom,
    '--framebuffer', 'screen', '16', '16', '--edges', String(count)];
  if (from) args.push('--from', String(from));
  for (const [edge, level] of drives) args.push('--set', String(edge), 'button', String(level));
  return execFileSync(binary, args, {maxBuffer: 16 * 1024 * 1024});
}

async function save(page, expected, first, last, shortcut = false) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    shortcut ? page.keyboard.press('Control+s') : page.click('#save')
  ]);
  const name = download.suggestedFilename();
  assert.match(name, /\.ftrace$/);
  assert.deepEqual(name.match(/\d+/g).slice(-2), [String(first), String(last)]);
  const bytes = readFileSync(await download.path());
  assert.ok(bytes.equals(expected), name + ' differs from the CLI recording');
  return bytes;
}

function upload(page, buffer) {
  return page.setInputFiles('#file', {name: 'saved.ftrace', mimeType: 'application/octet-stream', buffer});
}

async function rejectImport(page, malformed) {
  // A successful save or breakpoint jump may already have a notice open.
  const status = await page.textContent('#notice');
  await upload(page, encodeTrace(malformed));
  await page.waitForFunction(old => {
    const notice = document.getElementById('notice');
    return !notice.hidden && notice.textContent !== old;
  }, status);
}

async function checkRecording(page) {
  await page.waitForSelector('#startLive');
  assert.equal(await page.textContent('#cursor'), '219');
  const original = reference(536, [[232, 1], [244, 0]]);
  await save(page, original, 0, 535);
  await page.click('#editInputs');
  await page.selectOption('[data-input="' + button + '"]', '1');
  await page.click('#applyInputs');
  await page.click('#before');
  const edited = reference(536, [[219, 1], [232, 1], [244, 0]]);
  assert.ok(!edited.equals(original));
  await save(page, edited, 0, 535, true);
  assert.equal(await page.textContent('#cursor'), '219');
  assert.equal(await page.getAttribute('#before', 'aria-pressed'), 'true');
  await page.click('#restore');
  await page.click('#after');
}

async function rollHistory(page) {
  await page.click('#startLive');
  const toggle = () => page.click('[data-live-input="' + button + '"]');
  const advance = end => page.evaluate(limit => {
    let count = limit - trace.edges.at(-1).edge - 1;
    while (count > 0) {
      const n = Math.min(count, 512);
      advanceLive(n);
      count -= n;
    }
  }, end);
  await advance(260);
  await toggle();
  await advance(272);
  await toggle();
  await advance(1024);
  const drives = [[260, 1], [272, 0]];
  await save(page, reference(1024, drives), 0, 1023);

  // At 4096 samples, one more batch of 512 leaves 3584 samples. The
  // first retained edge has a rising input, and the earlier writes that
  // inverted the display are gone. Later writes undo the inversion.
  await toggle();
  await advance(1036);
  await toggle();
  await advance(4096);
  await advance(4608);
  await page.click('#first');
  assert.equal(await page.textContent('#cursor'), '1024');
  const segment = reference(4608, [...drives, [1024, 1], [1036, 0]], 1024);
  const bytes = await save(page, segment, 1024, 4607, true);
  assert.equal(bytes.toString('ascii', 0, 4), 'FTR2');
  return bytes;
}

async function checkImage(page, expected) {
  const pixels = await page.locator('#framebuffer').evaluate(canvas => {
    const image = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    return Array.from({length: image.width * image.height}, (_, i) => Number(image.data[4*i+1] > 128));
  });
  assert.deepEqual(pixels, expected.flatMap(byte =>
    Array.from({length: 8}, (_, bit) => (byte >> (7 - bit)) & 1)));
  await page.click('#ram');
  await page.fill('#address', '0');
  await page.press('#address', 'Enter');
  assert.equal(await page.isVisible('#partial'), false);
  assert.deepEqual((await page.locator('#words output').allTextContents()).map(Number), expected);
  await page.click('#overview');
}

async function checkImport(page, bytes) {
  const segment = readTrace(bytes);
  assert.equal(segment.previous.edge, 1023);
  assert.deepEqual(segment.words.slice(0, 32), inverted);
  assert.equal(segment.previous.after[button], 0);
  assert.equal(segment.edges[0].after[button], 1);
  const short = {...segment, edges: segment.edges.slice(0, 2)};
  // Reject a gap before the window without tearing down the live machine.
  await rejectImport(page, {...short, previous: {...segment.previous, edge: 1022}});
  assert.ok(await page.isVisible('#liveControls'));
  assert.equal(await page.textContent('#cursor'), '1024');
  await page.click('#last');
  assert.equal(await page.textContent('#cursor'), '4607');

  await upload(page, bytes);
  await page.waitForSelector('#liveControls', {state: 'hidden'});
  assert.equal(await page.isVisible('#runControls'), false);
  assert.equal(await page.getAttribute('#wave', 'aria-valuemin'), '1024');
  assert.equal(await page.getAttribute('#wave', 'aria-valuemax'), '4607');
  if (await page.isEnabled('#last')) await page.click('#last');
  await checkImage(page, heart);
  await page.click('#breakpoint');
  await page.fill('#bpSignal', 'button');
  await page.selectOption('#bpKind', 'rise');
  await page.selectOption('#bpPhase', 'after');
  await page.click('#bpSet');
  await page.click('#bpPrev');
  assert.equal(await page.textContent('#cursor'), '1024');
  assert.equal(await page.textContent('#probe'), 'button');
  await page.click('#before');
  await checkImage(page, inverted);

  // A short RAM snapshot must leave the good recording exportable.
  await rejectImport(page, {...short, words: short.words.slice(1)});
  assert.equal(await page.textContent('#cursor'), '1024');
  assert.equal(await page.getAttribute('#breakpoint', 'aria-pressed'), 'true');
  await save(page, bytes, 1024, 4607);
}

async function checkBanks(page) {
  // Neither port reads address 3. Only the snapshot can provide these words.
  const bytes = execFileSync(binary, ['trace', join(samples, 'ram/board.fab'), '--from', '2', '--edges', '5',
    '--set', '0', 'bus_write', '3', '--set', '0', 'bus_enable', '1', '--set', '0', 'bus_data', '165',
    '--set', '1', 'bus_bank', '1', '--set', '1', 'bus_data', '90', '--set', '2', 'bus_enable', '0']);
  await upload(page, bytes);
  await page.waitForFunction(() => document.getElementById('cursor').textContent === '2');
  await page.click('#ram');
  await page.click('#before');
  for (const [name, value] of [['memory_a', '0xA5'], ['memory_b', '0x5A']]) {
    await page.selectOption('#bank', {label: name});
    assert.equal(await page.textContent('[data-address="3"] output'), value);
  }
  assert.match(await page.textContent('#lastWrite'), /edge 1$/);
  // A word can fit the width and still contradict the predecessor write.
  const inconsistent = readTrace(bytes);
  inconsistent.words[16 + 3] ^= 1;
  await rejectImport(page, inconsistent);
  assert.equal(await page.textContent('[data-address="3"] output'), '0x5A');
  await save(page, bytes, 2, 4);
}

// A writes exactly once in live mode. Its last write must survive even
// after B has reused that sample's slot many times in a single update.
async function checkFastHistory(page) {
  const args = ['trace', join(samples, 'ram/board.fab'), '--framebuffer', 'memory_b', '8', '16',
    '--set', '0', 'bus_write', '3', '--set', '0', 'bus_data', '165'];
  const viewer = join(samples, '../source/distribution/viewer/index.html');
  const source = execFileSync(binary, [...args, '--edges', '1', '--viewer', viewer], {encoding: 'utf8'});
  const nodes = readTrace(embedded(source, 'trace')).nodes;
  await page.goto('about:blank');
  await page.setContent(source);
  await page.click('#startLive');
  async function drive(edge, name, value) {
    args.push('--set', String(edge), name, String(value));
    const i = nodes.findIndex(n => n.name === name);
    const control = page.locator('[data-live-input="' + i + '"]');
    if (nodes[i].width > 1) {
      await control.fill(String(value));
      await control.press('Enter');
    } else await control.click();
  }
  async function checkWindow(end) {
    const expected = execFileSync(binary, [...args, '--edges', String(end), '--last', '4096']);
    return readTrace(await save(page, expected, end - 4096, end - 1));
  }
  await page.evaluate(() => advanceLive(1022));
  await drive(1023, 'bus_enable', 1);
  await page.evaluate(() => advanceLive(1));
  await drive(1024, 'bus_bank', 1);
  await drive(1024, 'bus_write', 7);
  await drive(1024, 'bus_data', 90);
  await page.click('#ram');
  await page.selectOption('#bank', {label: 'memory_a'});
  await page.evaluate(() => advanceLive(65536));
  assert.equal(await page.textContent('#lastWrite'), '0x3 ← 0xA5 · edge 1023');
  assert.equal(await page.textContent('[data-address="3"] output'), '0xA5');
  await checkWindow(66560);

  // The next change lands exactly on the first retained edge. The words
  // before it and the preceding sample must still describe B's old data.
  await page.selectOption('#bank', {label: 'memory_b'});
  await drive(66560, 'bus_data', 36);
  await page.evaluate(() => advanceLive(4096));
  const segment = await checkWindow(70656);
  assert.equal(segment.previous.edge, 66559);
  assert.equal(segment.words[3], 165);
  assert.equal(segment.words[16 + 7], 90);
  await page.click('#first');
  await page.click('#before');
  assert.equal(await page.textContent('#lastWrite'), '0x7 ← 0x5A · edge 66559');
  assert.equal(await page.textContent('[data-address="7"] output'), '0x5A');
  await page.click('#after');
  assert.equal(await page.textContent('[data-address="7"] output'), '0x24');
}

// A RAM-free segment still has an empty snapshot. Cross an output batch
// with maximum-width signals and absolute edges beyond the CLI time limit.
async function checkWideSegment(page) {
  const end = 0xffffffff, start = end - 103;
  const nodes = Array.from({length: 1024}, (_, i) => ({
    name: 'v_' + i, op: 'const', literal: end, args: [], width: 32
  }));
  const values = nodes.map(node => node.literal);
  const row = edge => ({edge, before: values, after: values});
  const edges = Array.from({length: end - start + 1}, (_, i) => row(start + i));
  const bytes = encodeTrace({nodes, words: [], previous: row(start - 1), edges});
  assert.ok(bytes.length > 1024 * 1024);
  await upload(page, bytes);
  await page.waitForFunction(at => document.getElementById('cursor').textContent === String(at), start);
  await save(page, bytes, start, end);
}

async function main() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 900}, acceptDownloads: true});
    const errors = [];
    page.on('pageerror', error => errors.push(error));
    page.setDefaultTimeout(10000);
    await page.setContent(html);
    await checkRecording(page);
    const bytes = await rollHistory(page);
    await checkImport(page, bytes);
    await checkBanks(page);
    await checkWideSegment(page);
    await checkFastHistory(page);
    assert.deepEqual(errors, []);
    console.log('Passed trace downloads, input edits, live windows, RAM snapshots, first transitions and re-import.');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
