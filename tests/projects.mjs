// Exercise multi-file projects through the real CLI from an unrelated directory.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';

import {readSignalOrigins} from '../source/distribution/inspector/origins.js';

const cli = resolve(process.argv[2] || 'build/omega-program');
const work = mkdtempSync(join(tmpdir(), 'fabrica-projects-'));
const path = name => join(work, name);
function file(name, contents) {
  mkdirSync(dirname(path(name)), {recursive: true});
  writeFileSync(path(name), contents);
  return path(name);
}

function invoke(command, board, expected = 0, ...extra) {
  const result = spawnSync(cli, [command, board, ...extra], {cwd: work});
  if (result.error) throw result.error;
  assert.equal(result.status, expected, [command, board, result.stderr].join(' '));
  if (expected) assert.equal(result.stdout.length, 0);
  else assert.equal(result.stderr.length, 0);
  return result;
}

function failure(board, source, line, message) {
  const stderr = invoke('check', board, 1).stderr.toString();
  assert.ok(stderr.includes(source + ':' + line + ':'), stderr);
  assert.match(stderr, message);
}

const component = value => 'component Pin\nvalue 1 const ' + value + '\noutput value\nend';
const branch = name => [
  'use ../shared/pin.fab as common',
  'component Channel',
  'instance inner common.Pin',
  'value 1 ' + name + ' inner.value',
  'output value',
  'end'
].join('\r\n');

try {
  // Diamond import with two distinct Channel definitions and one shared
  // Pin definition. No file has a final newline. Ports bind lexically.
  const pin = file('shared/pin.fab', component(1));
  const a = file('parts/left.fab', branch('buf'));
  const b = file('parts/right.fab', branch('not').replace('../shared', '../parts/../shared/.'));
  const imports = 'use ../parts/left.fab as a\nuse ../parts/right.fab as b\n';
  const root = file('boards/main.fab', imports + [
    'instance left a.Channel',
    'instance right b.Channel',
    'different 1 xor left.value right.value'
  ].join('\n'));
  for (const name of [pin, a, b, root]) assert.equal(invoke('check', name).stdout.toString(), 'ok\n');
  invoke('build', pin, 1);
  const circuit = invoke('build', root).stdout;
  assert.deepEqual(invoke('build', 'boards/./main.fab').stdout, circuit);
  const map = readSignalOrigins(invoke('origins', root).stdout);
  assert.deepEqual(map.files.map(f => f.path), [root, a, b, pin]);
  assert.equal(map.files[1].source, branch('buf'));
  for (const [side, owner] of [['left', 1], ['right', 2]]) {
    const name = side + '.inner.value';
    assert.deepEqual(map.signals.find(s => s.name === name),
      {name, file: 3, line: 2, instanceFile: owner, instanceLine: 3});
  }
  assert.match(invoke('origins', root, 1, 'extra').stderr.toString(), /unexpected arguments/);
  const same = file('same.fab', [
    component(1),
    branch('buf').split('\r\n').slice(1).join('\n').replace('common.', '').replace('Channel','Left'),
    branch('not').split('\r\n').slice(1).join('\n').replace('common.', '').replace('Channel','Right'),
    'instance left Left', 'instance right Right', 'different 1 xor left.value right.value'
  ].join('\n'));
  assert.deepEqual(invoke('build', same).stdout, circuit);

  const saved = file('saved.fabc', circuit);
  assert.match(invoke('origins', saved, 1).stderr.toString(), /source board/);
  const commands = ['trace', 'omega', 'wasm', 'verilog'];
  const outputs = commands.map(command => invoke(command, root).stdout);
  rmSync(pin);
  failure(root, a, 1, /cannot load library.*pin\.fab/);
  commands.forEach((command,i) => assert.deepEqual(invoke(command, saved).stdout, outputs[i]));

  file('shared/pin.fab', component(0));
  assert.notDeepEqual(invoke('build', root).stdout, circuit);
  file('shared/pin.fab', component(2));
  failure(root, pin, 2, /literal/);
  assert.match(invoke('origins', root, 1).stderr.toString(), /pin[.]fab:2:.*literal/);
  file('shared/pin.fab', 'signal 1 input');
  failure(root, pin, 1, /library files/);
  file('shared/pin.fab', '# cycle\r\nuse ../parts/left.fab as parent');
  failure(root, pin, 2, /cyclic/);
  file('shared/pin.fab', component(1));

  const bad = source => file('boards/bad.fab', source);
  for (const [source, line, reason] of [
    [imports+'instance x common.Pin', 3, /unknown import alias/],
    [imports+'instance x a.Pin', 3, /unknown component/],
    [imports+'instance x Channel', 3, /unknown component/],
    [imports+'use ../shared/pin.fab as a\nx 1 input', 3, /duplicate import alias/],
    ['use bad.fab as self', 1, /cyclic/],
    ['use /absolute.fab as path', 1, /relative/],
    ['component Broken\nuse ../shared/pin.fab as bad\nend', 2, /use/]
  ]) {
    const board = bad(source);
    failure(board, board, line, reason);
  }

  // Per-project limits apply to unique files, while every import consumes
  // one link. Exercise the last bit of the dependency graph as well.
  const leaves = Array.from({length: 64}, (_,i) => {
    file('leaf'+i+'.fab', component(i % 2));
    return 'use leaf'+i+'.fab as leaf'+i;
  });
  const top = lines => file('limit.fab', [...lines, 'instance p leaf0.Pin'].join('\n'));
  const full = top(leaves.slice(0,63));
  invoke('check', full);
  assert.equal(readSignalOrigins(invoke('origins', full).stdout).files.length, 64);
  const wide = file('wide.fab', Array.from({length: 4096}, (_,i) => 's'+i+' 1 input').join('\n'));
  assert.equal(readSignalOrigins(invoke('origins', wide).stdout).signals.at(-1).line, 4096);
  failure(top(leaves),path('limit.fab'),64,/64 source files/);
  const aliases = Array.from({length:257}, (_,i) => 'use leaf0.fab as leaf'+i);
  invoke('check', top(aliases.slice(0,256)));
  failure(top(aliases),path('limit.fab'),257,/256 imports/);
  // Exactly 256 KiB is legal. The final dependency is empty until the
  // last check, when a single extra source byte must trigger the limit.
  const padded = code => (code + '\n#').padEnd(65536, 'x');
  const boundary = file('size.fab', padded([...leaves.slice(0,4), 'instance p leaf0.Pin'].join('\n')));
  for (let i = 0; i < 3; ++i) file('leaf'+i+'.fab', padded(component(1)));
  file('leaf3.fab', '');
  invoke('check', boundary);
  file('leaf3.fab', '\n');
  failure(boundary, boundary, 4, /limits/);
  console.log('Passed file-relative imports, shared dependencies, diagnostics and standalone artifact checks.');
} finally {
  rmSync(work, {recursive:true, force:true});
}
