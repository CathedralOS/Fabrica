// Check the parallel row logic against the eight neighbors of each cell.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readTrace} from './wire.cjs';

const cli = process.argv[2] || 'build/omega-program';
const board = 'samples/life/board.fab';
const seed = [0,7280,0,17028,17028,17028,7280,0,7280,17028,17028,17028,0,7280,0,0];
function evolve(rows) {
  return rows.map((row, y) => {
    let result = 0;
    for (let x = 0; x < 16; ++x) {
      let neighbors = 0;
      for (let dy = -1; dy <= 1; ++dy) {
        for (let dx = -1; dx <= 1; ++dx) {
          if (dx || dy) neighbors += (rows[(y+dy+16)%16] >> ((x+dx+16)%16)) & 1;
        }
      }
      if (neighbors === 3 || (neighbors === 2 && ((row >> x) & 1))) result |= 1 << x;
    }
    return result;
  });
}

function compare(count, drives) {
  const args = ['trace',board,'--edges',String(count),'--framebuffer','screen','16','16'];
  for (const [edge,name,value] of drives) args.push('--set',String(edge),name,String(value));
  const trace = readTrace(execFileSync(cli, args, {maxBuffer: 4*1024*1024}));
  const index = new Map(trace.nodes.map((n,i) => [n.name,i]));
  assert(index.get('pause') > 255);
  assert.equal(index.get('screen'), trace.panel.signal);
  let rows = seed, scan = 0;
  const screen = Array(16).fill(0), populations = [];
  for (const {edge, before, after} of trace.edges) {
    const input = name => before[index.get(name)];
    const generation = evolve(rows);
    assert.equal(input('scan'), scan);
    assert.equal(input('grid.pixels'), rows[scan]);
    assert.equal(after[trace.panel.signal], screen[scan]);
    if (!input('reset')) {
      screen[scan] = rows[scan];
      if (scan === 15) populations.push(screen.reduce((n,row) => n+row.toString(2).replaceAll('0','').length, 0));
    }
    const next = scan === 15 && !input('pause') ? generation.slice() : rows.slice();
    if (input('write')) next[input('row')] = input('pattern');
    if (input('reset')) rows = seed;
    else rows = next;
    scan = input('reset') ? 0 : (scan+1)%16;
    for (let i = 0; i < 16; ++i) {
      assert.equal(input('grid.r'+i+'.next'), generation[i], 'rule at edge '+edge+' row '+i);
      assert.equal(after[index.get('grid.cells'+i)], rows[i], 'state at edge '+edge+' row '+i);
    }
  }
  return populations;
}

assert.deepEqual(compare(96, [[32,'pause',1],[48,'pause',0],[76,'reset',1],[77,'reset',0]]),
  [48,56,72,72,48]);
// Write every row, including both seams. A manual write overrides evolution,
// and reset wins even when the writer remains enabled.
const writes = [[0,'pause',1],[0,'write',1]];
for (let i = 0; i < 16; ++i) {
  writes.push([i,'row',i], [i,'pattern', (i * 40503 + 32769) % 65536]);
}
writes.push([16,'write',0],[16,'pause',0],[79,'write',1],[79,'pattern',65535],
  [80,'reset',1],[81,'write',0],[81,'reset',0]);
compare(120, writes);
console.log('Passed parallel Life rules, wrapping neighbors, manual writes, scan and reset.');
