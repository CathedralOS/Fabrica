const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { readSignalOrigins: read } = require('../source/distribution/inspector/origins.js');

// Independent FSO1 vectors. Lengths count bytes, including in multibyte source comments.
function uint(value) {
  return value < 128 ? [value] : [(value & 127) | 128, ...uint(Math.floor(value / 128))];
}
const blob = (bytes) => [...uint(bytes.length), ...bytes];
const file = (path, source) => blob([0, 0, ...blob(Buffer.from(path)), 1, ...blob(Buffer.from(source))]);
const signal = (name, file = 0, line = 1, instanceFile = 0, instanceLine = 0) =>
  blob([
    0,
    0,
    ...blob(Buffer.from(name)),
    1,
    ...uint(file),
    2,
    ...uint(line),
    3,
    ...uint(instanceFile),
    4,
    ...uint(instanceLine),
  ]);
const header = [...Buffer.from('FSO1')];
function encode(files, signals) {
  return Uint8Array.from([
    ...header,
    ...uint(files.length),
    ...uint(signals.length),
    ...files.flat(),
    ...signals.flat(),
  ]);
}
const board = file('main.fab', 'x 1 input');
const x = signal('x');
const minimal = encode([board], [x]);
for (let end = 0; end < minimal.length; end++) assert.throws(() => read(minimal.subarray(0, end)));
assert.throws(() => read(minimal.with(3, 50)), /format/);
assert.throws(() => read(minimal.with(4, 65)), /file count/);
assert.throws(() => read(Uint8Array.from([...header, 1, ...uint(4097)])), /signal count/);
assert.throws(() => read(Uint8Array.from([...header, 129, 0, 1])), /noncanonical/);
assert.throws(() => read(Uint8Array.from([...minimal, 0])), /trailing/);
const reject = (files, signals, reason) => assert.throws(() => read(encode(files, signals)), reason);
reject([], [x], /file count/);
reject([board], [], /signal count/);
reject([board.with(1, 1)], [x], /era/);
reject([board.with(0, board[0] - 1)], [x], /truncated/);
reject([board], [x.with(0, x[0] + 1)], /frame length/);
reject([board], [x.with(2, 1)], /expected field/);
reject([board], [[x[0] + 1, ...x.slice(1), 0]], /unexpected field/);
reject([board, board], [x], /duplicate path/);
reject([board], [x, x], /duplicate signal/);
for (const path of ['', 'a'.repeat(4097), 'a\0b', [255]]) reject([file(path, 'x 1 input')], [x]);
reject([file('bad.fab', [255])], [x], TypeError);
for (const name of ['', 'x'.repeat(33), '1x', 'x.', '.x', 'x.1a', 'c..x', 'µ', 'x\0'])
  reject([board], [signal(name)], /signal name/);

const script = '# test µ\r \tx 1 input\r\n  instance\ta Unit x\ninstance b Unit x';
const unit = 'component Unit\n\t_x2 1 input\nend\n';
const sources = [file('main', script), file('unit', unit), file('empty', '')];
const a = signal('a._x2', 1, 2, 0, 3);
const b = signal('b._x2', 1, 2, 0, 4);
const repeated = read(encode(sources, [signal('x', 0, 2), a, b]));
assert.equal(repeated.files[0].source, script);
assert.equal(repeated.files[2].source, '');
assert.deepEqual(repeated.signals[2], { name: 'b._x2', file: 1, line: 2, instanceFile: 0, instanceLine: 4 });
for (const invalid of [
  signal('x', 3, 2),
  signal('x', 0, 0),
  signal('x', 0, 5),
  signal('a._x2', 1, 2, 0, 0),
  signal('a._x2', 1, 2, 3, 3),
  signal('a._x2', 1, 2, 0, 8),
])
  reject(sources, [invalid], /location/);
reject(sources, [signal('x', 0, 1)], /declaration/);
reject(sources, [signal('x', 0, 2, 1)], /root instance/);
reject(sources, [signal('x', 0, 2, 0, 3)], /root instance/);
reject(sources, [signal('a._x', 1, 2, 0, 3)], /declaration/);
reject(sources, [signal('a._x2', 1, 2, 0, 4)], /instance mismatch/);
reject(sources, [signal('a._x2', 1, 2, 0, 2)], /instance mismatch/);

const long = 'a'.repeat(32);
const source = (long + ' 1 input\n#').padEnd(65536, ' ');
const large = ['x'.repeat(4096), 'b', 'c', 'd'].map((name) => file(name, source));
assert.equal(read(encode(large, [signal(long)])).files.length, 4);
reject([...large, file('e', ' ')], [signal(long)], /source too large/);
reject([file('e', source + ' ')], [signal(long)], /source too large/);

const names = Array.from({ length: 4096 }, (_, i) => 'n' + i);
const many = [file('board', names.map((name) => name + ' 1 input').join('\n'))];
for (let i = 1; i < 64; i++) many.push(file('unused' + i, ''));
const limit = read(
  encode(
    many,
    names.map((name, i) => signal(name, 0, i + 1)),
  ),
);
assert.equal(limit.signals.at(-1).line, 4096);
assert.equal(limit.files.length, 64);

// Verify real compiler sites, including ports bound to different actual arguments.
const cli = process.argv[2] || 'build/omega-program';
const origins = (path) => read(execFileSync(cli, ['origins', path]));
const controller = 'samples/flashlight/controller.fab';
const result = origins(controller);
assert.ok(Object.isFrozen(result));
for (const records of [result.files, result.signals])
  assert.ok(Object.isFrozen(records) && records.every(Object.isFrozen));
assert.deepEqual(result.files, [{ path: controller, source: readFileSync(controller, 'utf8') }]);
assert.equal(result.signals.length, 22);
assert.deepEqual(result.signals[2], { name: 'pc', file: 0, line: 4, instanceFile: 0, instanceLine: 0 });
assert.deepEqual(result.signals.at(-1), {
  name: 'next_pin',
  file: 0,
  line: 26,
  instanceFile: 0,
  instanceLine: 0,
});

const timers = origins('samples/dual_timer/board.fab');
const timer = timers.files.findIndex((f) => f.path.endsWith('/timer.fab'));
const divider = timers.files.findIndex((f) => f.path.endsWith('/prescaler.fab'));
assert.equal(timers.files.length, 3);
for (const [side, instanceLine] of [
  ['left', 9],
  ['right', 10],
]) {
  const check = (suffix, file, line, owner, site) => {
    const name = side + '.' + suffix;
    assert.deepEqual(
      timers.signals.find((signal) => signal.name === name),
      { name, file, line, instanceFile: owner, instanceLine: site },
    );
  };
  check('enable', timer, 4, 0, instanceLine);
  check('count', timer, 13, 0, instanceLine);
  check('divider.phase', divider, 6, timer, 7);
}
console.log('Signal origins framing, source locations and nested imports passed.');
