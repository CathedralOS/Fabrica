// Run after make demo, or supply a sprite export and a Fabrica CLI binary.
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {mkdtempSync, readFileSync, rmSync, writeFileSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {chromium} = require('playwright');
const {embedded} = require('./wire.cjs');

const sprites = readFileSync(process.argv[2] || 'build/sprites.html', 'utf8');
const binary = process.argv[3] || 'build/omega-program';

function registerDemo() {
  const directory = mkdtempSync(join(tmpdir(), 'fabrica-'));
  try {
    const source = join(directory, 'register.fab');
    writeFileSync(source, 'data 32 input\nlatch 32 reg 0 data\nflag 1 bit latch 31\n');
    const template = join(__dirname, '../source/distribution/viewer/index.html');
    return execFileSync(binary, ['trace', source, '--edges', '14', '--set', '0', 'data', '2147483653',
      '--set', '3', 'data', '17', '--set', '5', 'data', '4294967295', '--set', '8', 'data', '0',
      '--set', '11', 'data', '1', '--viewer', template], {encoding: 'utf8'});
  } finally {
    rmSync(directory, {recursive: true, force: true});
  }
}

async function arm(page, signal, phase, kind, value) {
  if (!await page.isVisible('#bpDialog')) await page.click('#breakpoint');
  await page.fill('#bpSignal', signal);
  await page.selectOption('#bpPhase', phase);
  await page.selectOption('#bpKind', kind);
  if (kind === 'eq') await page.fill('#bpValue', value);
  await page.click('#bpSet');
  assert.equal(await page.isVisible('#bpDialog'), false);
  assert.equal(await page.getAttribute('#breakpoint', 'aria-pressed'), 'true');
}

async function checkStop(page, edge, signal, phase) {
  assert.equal(await page.textContent('#cursor'), String(edge));
  assert.equal(await page.textContent('#probe'), signal);
  assert.equal(await page.getAttribute('#' + phase, 'aria-pressed'), 'true');
}

async function checkSprites(page) {
  await page.setContent(sprites);
  await page.waitForSelector('#startLive');
  await page.keyboard.press('b');
  await page.waitForSelector('#bpDialog');
  await arm(page, 'collision', 'before', 'rise');
  await page.click('#startLive');
  assert.equal(await page.textContent('#cursor'), '255');
  assert.equal(await page.inputValue('#liveRate'), '8192');
  // The default live clock runs many edges per draw. Check the end of
  // history as well as the cursor so an overshoot and rewind cannot pass.
  async function runTo(edge) {
    await page.click('#play');
    await page.waitForFunction(() => playback === 0);
    await checkStop(page, edge, 'collision', 'before');
    assert.equal(await page.textContent('#bits'), '1');
  }
  await page.keyboard.down('d');
  await runTo(890);
  assert.equal(await page.getAttribute('#wave', 'aria-valuemax'), '890');
  await page.click('#after');
  assert.equal(await page.textContent('#bits'), '0');
  await page.click('#next');
  assert.equal(await page.textContent('#cursor'), '891');
  await runTo(898);
  assert.equal(await page.getAttribute('#wave', 'aria-valuemax'), '898');
  await page.keyboard.up('d');
  await page.click('#bpPrev');
  await checkStop(page, 890, 'collision', 'before');
  await page.click('#exitLive');
  assert.equal(await page.textContent('#cursor'), '255');
  assert.equal(await page.getAttribute('#breakpoint', 'aria-pressed'), 'true');

  await page.click('#bpNext');
  await checkStop(page, 890, 'collision', 'before');
  await page.click('#bpNext');
  await checkStop(page, 898, 'collision', 'before');
  await page.click('#bpPrev');
  await checkStop(page, 890, 'collision', 'before');
  await page.click('#after');
  await page.selectOption('#rate', '64');
  await runTo(898);
}

async function checkRegister(page) {
  const html = registerDemo();
  await page.setContent(html);
  await page.waitForSelector('#startLive');
  const next = async edge => {
    await page.click('#bpNext');
    assert.equal(await page.textContent('#cursor'), String(edge));
  };
  const bounded = async (button, edge) => {
    if (await page.isEnabled(button)) await page.click(button);
    assert.equal(await page.textContent('#cursor'), String(edge));
  };

  // Post-edge flag starts high. Its first sample is not a rising edge.
  await arm(page, 'flag', 'after', 'rise');
  await next(5);
  await bounded('#bpPrev', 5);
  await arm(page, 'flag', 'before', 'rise');
  await page.click('#bpPrev');
  await checkStop(page, 1, 'flag', 'before');
  await next(6);
  await arm(page, 'flag', 'after', 'fall');
  await next(8);
  await page.click('#bpPrev');
  await checkStop(page, 3, 'flag', 'after');
  await page.click('#breakpoint');
  await page.fill('#bpSignal', 'latch');
  const disabled = await page.locator('#bpKind option:disabled').evaluateAll(options => options.map(o => o.value));
  assert.deepEqual(disabled, ['rise', 'fall']);
  assert.equal(await page.inputValue('#bpKind'), 'change');
  assert.equal(await page.isVisible('#bpValue'), false);
  await arm(page, 'latch', 'before', 'change');
  await next(4);
  await next(6);

  // Consecutive equal samples each match, even with the high bit set.
  await arm(page, 'latch', 'before', 'eq', '0xFFFFFFFF');
  await next(7);
  await next(8);
  await bounded('#bpNext', 8);
  await page.click('#first');
  await arm(page, 'latch', 'after', 'eq', '0b10001');
  await next(3);
  await next(4);

  // Editing drops the second match. Restore must make it searchable again.
  await page.click('#editInputs');
  await page.fill('[data-input="0"]', '0');
  await page.click('#applyInputs');
  await page.click('#first');
  await next(3);
  await bounded('#bpNext', 3);
  await page.click('#restore');
  await next(4);

  await page.click('#breakpoint');
  await page.click('#bpClear');
  assert.equal(await page.isVisible('#bpDialog'), false);
  assert.notEqual(await page.getAttribute('#breakpoint', 'aria-pressed'), 'true');
  await page.keyboard.press('b');
  await page.selectOption('#bpKind', 'eq');
  for (const [signal, value] of [['missing', '1'], ['flag', '2'], ['latch', '4294967296'],
    ['latch', '-1'], ['latch', '0x'], ['latch', '']]) {
    await page.fill('#bpSignal', signal);
    await page.fill('#bpValue', value);
    if (await page.isEnabled('#bpSet')) await page.click('#bpSet');
    assert.ok(await page.isVisible('#bpDialog'), signal + ' = ' + value);
  }
  await arm(page, 'latch', 'after', 'eq', '2147483653');
  await page.click('#bpPrev');
  await checkStop(page, 2, 'latch', 'after');

  // An imported recording resets the condition but remains searchable.
  await page.setInputFiles('#file', {name: 'register.ftrace', mimeType: 'application/octet-stream',
    buffer: embedded(html, 'trace')});
  await page.waitForSelector('#startLive', {state: 'hidden'});
  assert.notEqual(await page.getAttribute('#breakpoint', 'aria-pressed'), 'true');
  await arm(page, 'latch', 'before', 'eq', '0');
  await page.click('#last');
  await page.keyboard.press('[');
  await checkStop(page, 11, 'latch', 'before');

  // Restarting playback from the end visits edge zero, where an equality
  // needs no predecessor. A subsequent jump must move strictly past it.
  await page.click('#last');
  await page.click('#after');
  await page.click('#play');
  await checkStop(page, 0, 'latch', 'before');
  assert.equal(await page.evaluate(() => playback), 0);
  await page.keyboard.press(']');
  await checkStop(page, 9, 'latch', 'before');
}

// A cut-off export should still be able to continue from the committed
// edge. Confirm the first match at a live history eviction boundary.
async function checkContinuation(page) {
  const directory = mkdtempSync(join(tmpdir(), 'fabrica-'));
  try {
    const source = join(directory, 'counter.fab');
    writeFileSync(source, 'count 32 reg 0 next\none 32 const 1\nnext 32 add count one\n');
    const template = join(__dirname, '../source/distribution/viewer/index.html');
    const html = execFileSync(binary, ['trace', source, '--edges', '32',
      '--until', 'count', 'before', 'eq', '2', '--viewer', template], {encoding: 'utf8'});
    await page.setContent(html);
    await page.waitForSelector('#startLive');
    assert.equal(await page.getAttribute('#breakpoint', 'aria-pressed'), 'false');
    await page.click('#last');
    assert.equal(await page.textContent('#cursor'), '2');
    await page.click('#startLive');
    await arm(page, 'count', 'after', 'eq', '4301');
    await page.evaluate(() => {
      for (let batch = 0; batch < 9; ++batch) advanceLive(512);
    });
    await checkStop(page, 4300, 'count', 'after');
    assert.equal(await page.getAttribute('#wave', 'aria-valuemax'), '4300');
    await arm(page, 'count', 'before', 'change');
    await page.click('#first');
    const oldest = Number(await page.textContent('#cursor'));
    assert.ok(oldest > 0);
    await page.click('#next');
    await page.keyboard.press('[');
    await checkStop(page, oldest, 'count', 'before');
    await page.click('#play');
    await page.waitForFunction(() => playback === 0);
    await checkStop(page, 4301, 'count', 'before');
  } finally {
    rmSync(directory, {recursive: true, force: true});
  }
}

async function main() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    for (const check of [checkSprites, checkRegister, checkContinuation]) {
      const page = await browser.newPage({viewport: {width: 1440, height: 900}});
      const errors = [];
      page.on('pageerror', error => errors.push(error));
      page.setDefaultTimeout(10000);
      await check(page);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('Passed live and recorded breakpoints, stepping, phase comparisons, validation, edits and imports.');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
