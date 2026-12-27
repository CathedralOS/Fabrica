// Exercise the largest bank in live mode and two banks sharing a Wire record.
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {mkdtempSync, readFileSync, rmSync, writeFileSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {chromium} = require('playwright');
const {embedded, encodeTrace, readTrace} = require('./wire.cjs');

const binary = process.argv[2] || 'build/omega-program';
const viewer = join(__dirname, '../source/distribution/viewer/index.html');

function compile(board, ...args) {
  return execFileSync(binary, ['trace', board, ...args.map(String)], {maxBuffer: 4 * 1024 * 1024});
}

async function save(page, expected) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  assert.ok(readFileSync(await file.path()).equals(expected), 'saved snapshot differs from the CLI');
}

function upload(page, buffer) {
  return page.setInputFiles('#file', {name: 'memory.ftrace', mimeType: 'application/octet-stream', buffer});
}

async function word(page, address, expected) {
  if (await page.isVisible('#address')) {
    await page.fill('#address', String(address));
    await page.press('#address', 'Enter');
  }
  assert.equal(Number(await page.textContent('[data-address="' + address + '"] output')), expected);
}

async function checkLive(page, board) {
  writeFileSync(board, `tick 16 reg 0 next
one 16 const 1
next 16 add tick one
address 16 input
data 32 input
write 1 input
storage 32 ram address address data write
`);
  const drives = ['--set', 0, 'address', 65535, '--set', 0, 'data', 0xffffffff,
    '--set', 0, 'write', 1, '--set', 1, 'write', 0];
  const html = compile(board, ...drives, '--edges', 2, '--viewer', viewer).toString();
  const {nodes} = readTrace(embedded(html, 'trace'));
  await page.setContent(html);
  await page.waitForSelector('#startLive');
  await page.click('#ram');
  assert.equal(await page.textContent('#memSize'), '65536 × 32 bit');
  assert.equal(await page.textContent('#readData'), '0x00000000');
  await word(page, 65535, 0xffffffff);
  await page.click('#next');
  assert.equal(await page.textContent('#readData'), '0xFFFFFFFF');

  // Change a different page in live mode. The single top-address write
  // must survive several history trims even without another read.
  await page.click('#startLive');
  for (const [name, value] of [['address', 4096], ['data', 0x89abcdef], ['write', 1]]) {
    drives.push('--set', 2, name, value);
    const i = nodes.findIndex(node => node.name === name);
    const field = page.locator('[data-live-input="' + i + '"]');
    if (name === 'write') await field.click();
    else {
      await field.fill(String(value));
      await field.press('Enter');
    }
  }
  await page.click('#breakpoint');
  await page.fill('#bpSignal', 'tick');
  await page.selectOption('#bpPhase', 'after');
  await page.selectOption('#bpKind', 'eq');
  await page.fill('#bpValue', '9000');
  await page.click('#bpSet');
  await page.selectOption('#liveRate', '0');
  await page.click('#play');
  await page.waitForFunction(() => document.getElementById('cursor').textContent === '8999');
  await page.click('#first');
  const first = Number(await page.textContent('#cursor'));
  assert.ok(first >= 9000 - 4096);
  await page.click('#before');
  await word(page, 65535, 0xffffffff);
  await word(page, 4096, 0x89abcdef);
  const window = compile(board, ...drives, '--edges', 9000, '--from', first);
  assert.equal(window.toString('ascii', 0, 4), 'FTR2');
  const {words} = readTrace(window);
  assert.equal(words.length, 65536);
  assert.equal(words[65535], 0xffffffff);
  assert.equal(words[4096], 0x89abcdef);
  await save(page, window);
  await page.click('#exitLive');
  await word(page, 4096, 0);
  await upload(page, window);
  await page.waitForSelector('#startLive', {state: 'hidden'});
  assert.equal(await page.textContent('#cursor'), String(first));
  await page.click('#ram');
  await page.click('#before');
  await word(page, 65535, 0xffffffff);
  await word(page, 4096, 0x89abcdef);
  await save(page, window);
}

async function checkBanks(page, board) {
  writeFileSync(board, `small 2 const 3
large 13 input
byte 8 const 165
color 15 input
write 1 input
head 8 ram small small byte write
video 15 ram large large color write
`);
  // The first RAM consumes four words. Addresses 4091 and 4092 of the
  // second bank straddle a chunk boundary, and 8191 ends the short tail.
  const bytes = compile(board, '--edges', 5, '--from', 3, '--raster', 'color', 'small', 'small', 'write', 4, 4,
    '--set', 0, 'write', 1, '--set', 0, 'large', 4091, '--set', 0, 'color', 31,
    '--set', 1, 'large', 4092, '--set', 1, 'color', 992,
    '--set', 2, 'large', 8191, '--set', 2, 'color', 31744, '--set', 3, 'write', 0);
  const capture = readTrace(bytes);
  assert.equal(capture.words.length, 8196);
  await upload(page, bytes);
  await page.waitForSelector('#framebuffer');
  assert.equal(await page.textContent('#cursor'), '3');
  const pixel = await page.locator('#framebuffer').evaluate(canvas =>
    [...canvas.getContext('2d').getImageData(3, 3, 1, 1).data]);
  assert.deepEqual(pixel, [0, 0, 255, 255]);
  await page.click('#ram');
  await page.selectOption('#bank', {label: 'head'});
  await word(page, 3, 165);
  await page.selectOption('#bank', {label: 'video'});
  await word(page, 4091, 31);
  await word(page, 4092, 992);
  await word(page, 8191, 31744);

  // Reject malformed sizes, words and circuits before replacing the view.
  async function reject(change, message) {
    const invalid = structuredClone(capture);
    change(invalid);
    await upload(page, encodeTrace(invalid));
    await page.waitForFunction(text => {
      const notice = document.getElementById('notice');
      return !notice.hidden && notice.textContent.includes(text);
    }, message);
    assert.equal(await page.textContent('#cursor'), '3');
    assert.equal(await page.textContent('#lastWrite'), '0x1FFF ← 0x7C00 · edge 2');
  }
  await reject(t => t.words.pop(), 'Truncated integer');
  await reject(t => t.words.push(0), 'Unexpected bytes');
  await reject(t => t.words[4096] = 32768, 'RAM word width');
  await reject(t => t.words[8195] ^= 1, 'preceding RAM write');
  await reject(t => t.nodes[1].width = 16, 'Invalid circuit memory layout');
  await reject(t => t.nodes[1].width = 17, 'Invalid RAM ports');
  await save(page, bytes);
}

async function main() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  const dir = mkdtempSync(join(tmpdir(), 'fabrica-large-ram-'));
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 900}, acceptDownloads: true});
    const errors = [];
    page.on('pageerror', error => errors.push(error));
    page.setDefaultTimeout(10000);
    await checkLive(page, join(dir, 'full.fab'));
    await checkBanks(page, join(dir, 'split.fab'));
    assert.deepEqual(errors, []);
    console.log('Passed 16-bit RAM, rolling history, shared snapshot records, raster and malformed imports.');
  } finally {
    rmSync(dir, {recursive: true, force: true});
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
