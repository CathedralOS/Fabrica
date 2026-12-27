const assert = require('node:assert/strict');
const { join } = require('node:path');
const { chromium } = require('playwright');

async function test(page) {
  await page.context().setOffline(true);
  await page.setContent('<div id="tree"></div><div id="details"></div><div id="diagram"></div>');
  for (const file of ['components', 'outliner', 'details', 'schematic'])
    await page.addScriptTag({ path: join(__dirname, '../source/distribution/inspector', file + '.js') });

  const errors = await page.evaluate(() => {
    const state = { a: 0, b: 1 };
    const component = (id, label, children = [], groups = []) => ({ id, label, children, groups });
    const block = (id, x, read) => ({ id, x, y: 0, w: 140, read });
    const sheet = (blocks, wires, ports = []) => ({ blocks, wires, ports, width: 520, height: 120 });
    const root = component('board', 'Board');
    const sheets = { board: sheet([], []) };
    function addChip(id, x) {
      const read = (s) => s[id];
      const net = id + '.output';
      const register = component(id + '/pin', 'Pin', [], [
        { label: 'Register', fields: [{ key: 'value', label: 'Level', read }] },
      ]);
      root.children.push(component(id, 'Buffer', [register]));
      sheets.board.blocks.push(block(id, x, read));
      sheets.board.wires.push({ net, active: read, points: [[x + 140, 50], [x + 210, 50]] });
      sheets[id] = sheet(
        [block(register.id, 0, read)],
        [{ active: read, points: [[140, 50], [230, 50]] }],
        [{ id: 'out', label: 'Output', x: 230, y: 29, w: 120, net, read, active: read }],
      );
    }
    addChip('a', 0);
    addChip('b', 260);

    function rejection(root, sheets) {
      try {
        indexComponents(root, sheets);
      } catch (error) {
        return error.message;
      }
      return 'accepted';
    }
    const errors = [
      rejection({ ...root, children: [root.children[0], root.children[0]] }, sheets),
      rejection(root, { ...sheets, b: { ...sheets.b, blocks: sheets.a.blocks } }),
      rejection(root, { ...sheets, board: { ...sheets.board, wires: [] } }),
      rejection(root, { ...sheets, a: { ...sheets.a, ports: [...sheets.a.ports, ...sheets.a.ports] } }),
    ];
    const project = indexComponents(root, sheets);
    const tree = createOutliner(document.querySelector('#tree'), [root], (id) => {
      diagram.reveal(id);
      select(id);
    });
    const details = createDetails(document.querySelector('#details'), () => {
      throw new Error('Unexpected command');
    });
    const diagram = createSchematic(document.querySelector('#diagram'), project, select);
    function select(id) {
      tree.select(id);
      details(project.components.get(id), state);
      diagram.update(id, state);
    }
    select('board');
    return errors;
  });
  assert.deepEqual(errors, [
    'Duplicate component ID a',
    'Misplaced block a/pin in b',
    'Unbound port out on a',
    'Invalid port out on a',
  ]);
  for (const [id, value] of [['a', '0'], ['b', '1'], ['a', '0']]) {
    await page.locator('[data-open="' + id + '"]').click();
    await page.locator('[data-node="' + id + '/pin"] > .tree-line').click();
    assert.equal(await page.locator('#diagram').getAttribute('data-scope'), id);
    assert.equal(await page.locator('#value').textContent(), value);
    assert.equal(await page.locator('[data-port="out"] span:last-child').textContent(), value);
    await page.locator('[data-port="out"]').click();
    assert.equal(await page.locator('#details').getAttribute('data-selection'), id);
    assert.equal(await page.locator('g.traced').getAttribute('data-net'), id + '.output');
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    await test(await browser.newPage());
    console.log('Repeated chip instances kept independent selections, pin readings and routes.');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
