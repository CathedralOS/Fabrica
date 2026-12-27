// FLR1 is a single era-zero CompactBinary record. Its blob stores the
// physical inputs, image byte and expected device observation at each edge.
const replayHeader = [70, 76, 82, 49, 0];
const replayCapacity = 4096;
const replayByteLimit = 19 + 3 * replayCapacity;
const lastReplayTick = 0xffffffff;

function saveFlashlightReplay(edges, cursor) {
  const result = replayHeader.slice();
  function uint(value) {
    while (value >= 128) {
      result.push(128 | (value & 127));
      value >>>= 7;
    }
    result.push(value);
  }
  function field(tag, value) {
    result.push(tag);
    uint(value);
  }
  field(0, edges[0].tick);
  field(1, cursor);
  field(2, edges[0].retained);
  field(3, 3 * edges.length);
  for (const { inputs, word } of edges) {
    const { cellA, cellB, switchOn, image } = inputs;
    result.push(cellA | (cellB << 2) | (+switchOn << 4), image, word);
  }
  return Uint8Array.from(result);
}

function readFlashlightReplay(bytes, observe) {
  function check(condition, reason) {
    if (!condition) throw new Error('Invalid replay. ' + reason);
  }
  check(bytes instanceof Uint8Array && bytes.length <= replayByteLimit, 'Unexpected file size.');
  let offset = 0;
  function expect(value) {
    check(bytes[offset++] === value, 'Expected an FLR1 recording.');
  }
  function field(tag) {
    expect(tag);
    let value = 0;
    for (let scale = 1; scale <= 2 ** 28; scale *= 128) {
      check(offset < bytes.length, 'Incomplete field.');
      const byte = bytes[offset++];
      value += (byte & 127) * scale;
      if (byte < 128) {
        check((scale === 1 || byte !== 0) && value <= 0xffffffff, 'Invalid integer.');
        return value;
      }
    }
    throw new Error('Invalid replay integer.');
  }
  for (const byte of replayHeader) expect(byte);
  const first = field(0);
  const cursor = field(1);
  let retained = field(2);
  const size = field(3);
  const count = size / 3;
  check(size === bytes.length - offset && size % 3 === 0, 'Incorrect payload length.');
  check(cursor < count && count <= replayCapacity, 'Invalid step count or cursor.');
  check(first >= 1 && first + count - 1 <= lastReplayTick, 'Invalid step range.');
  check(retained < 8 && (first > 1 || retained === 0), 'Invalid initial registers.');

  const edges = [];
  for (let i = 0; i < count; i++) {
    const tick = first + i;
    const contacts = bytes[offset++];
    const cellA = contacts & 3;
    const cellB = (contacts >> 2) & 3;
    check(contacts < 32 && cellA < 3 && cellB < 3, 'Invalid contacts at step ' + tick + '.');
    const inputs = { cellA, cellB, switchOn: !!(contacts & 16), image: bytes[offset++] };
    const edge = observe(tick, retained, inputs);
    check(edge.word === bytes[offset++], 'Observation mismatch at step ' + tick + '.');
    edges.push(edge);
    retained = edge.word & 7;
  }
  return { edges, cursor };
}

// Only powered edges execute a slot. A reset can have several independent
// blockers. Keep each one addressable by the corresponding catalog field.
const pinActions = ['Hold', 'Set', 'Clear', 'Toggle', 'Reset'];

function pinCause(edge) {
  const { cellA, cellB, switchOn, image } = edge.inputs;
  const blockers = [];
  if (!switchOn) blockers.push(Object.freeze({ owner: 'switch', key: 'closed', reason: 'open' }));
  for (const [owner, value] of [['cellA', cellA], ['cellB', cellB]]) {
    if (value !== 1)
      blockers.push(Object.freeze({ owner, key: 'position', reason: value === 0 ? 'removed' : 'reversed' }));
  }
  return Object.freeze({
    tick: edge.tick,
    action: pinActions[edge.action],
    slot: edge.executed,
    image,
    before: edge.retained >> 2,
    pin: edge.values.controller.pin,
    blockers: Object.freeze(blockers),
  });
}

// A Hold forwards the incoming value. A Toggle consumes it and writes a
// new one, so an earlier Toggle is a useful step to inspect in its own right.
function explainOutput(edges, index) {
  const edge = edges[index];
  if (!edge) return undefined;
  const cause = pinCause(edge);
  let prior = null;
  if (cause.action === 'Hold' || cause.action === 'Toggle') {
    let i = index - 1;
    while (i >= 0 && pinActions[edges[i].action] === 'Hold') i--;
    prior = i >= 0 ? pinCause(edges[i]) : Object.freeze({
      tick: null,
      action: edges[0].tick === 1 ? 'Initial' : 'Checkpoint',
      pin: edges[0].retained >> 2,
    });
  }
  return Object.freeze({ lit: !!edge.values.led.lit, cause, prior });
}

// The same observation path checks live commands and imported recordings.
// The circuit has two registers. Restore both on every call so a rejected
// import or a fork in history cannot influence later observations.
function createFlashlightSession(device, direct, properties, readFields) {
  direct.init();
  const signals = new Uint32Array(direct.memory.buffer, 0, 6);
  // This 22-signal circuit uses the 256-slot bank. Read the settled opcode
  // and PC before stepping forward to the next instruction.
  const before = new Uint32Array(direct.memory.buffer, 256 * 4, 14);
  let edges = [];
  let cursor = -1;

  function observe(tick, retained, { cellA, cellB, switchOn, image }) {
    const position = (n) => Number.isInteger(n) && n >= 0 && n <= 2;
    const contacts = position(cellA) && position(cellB) && typeof switchOn === 'boolean';
    if (!contacts || !Number.isInteger(image) || image < 0 || image > 255)
      throw new Error('Invalid inputs at step ' + tick + '.');
    const captured = device.capture(retained, cellA, cellB, +switchOn, image);
    if (captured < 0 || captured >= 5 * 256) throw new Error('The device rejected step ' + tick + '.');
    const word = captured & 255;
    const action = captured >> 8;
    const values = readFields(properties, (selector) =>
      device.read(selector, word, cellA, cellB, +switchOn, image),
    );
    signals.set([values.supply.powered, image, retained & 3, retained >> 2]);
    direct.step();
    const [power, , pc, pin, led, reset] = signals;
    const observed = pc | (pin << 2) | (led << 3) | (power << 4) | (reset << 7);
    if (observed !== (word & 0x9f)) throw new Error('Controller mismatch at step ' + tick + '.');
    const slot = retained & 3;
    const opcode = values.firmware['slot' + slot];
    if (before[2] !== slot || before[13] !== opcode || action !== (power ? opcode : 4))
      throw new Error('Pin action mismatch at step ' + tick + '.');
    const controller = values.controller;
    const inputsMatch =
      values.cellA.position === cellA && values.cellB.position === cellB &&
      values.firmware.image === image && values.switch.closed === +switchOn;
    const outputsMatch =
      pc === controller.pc && pin === controller.pin && led === values.led.lit &&
      reset === controller.reset && power === values.supply.powered;
    const registersMatch =
      values.pcRegister.pc === pc && values.pinRegister.pin === pin && values.pcRegister.reset === reset;
    const contactsMatch =
      values.contacts.missing === ((word >> 5) & 1) && values.contacts.reversed === ((word >> 6) & 1);
    const slotsMatch = [0, 1, 2, 3].every((i) => values.firmware['slot' + i] === ((image >> (2 * i)) & 3));
    if (!inputsMatch || !outputsMatch || !registersMatch || !contactsMatch || !slotsMatch)
      throw new Error('Property mismatch at step ' + tick + '.');
    return Object.freeze({
      tick,
      retained,
      word,
      action,
      executed: power ? slot : null,
      inputs: Object.freeze({ cellA, cellB, switchOn, image }),
      values,
    });
  }

  // Prepare every edge before publishing any of them. A firmware swap
  // includes power off and, if the switch was closed, power on again.
  function commit(changes, restart = false) {
    let previous = restart ? undefined : edges[cursor];
    const pending = [];
    for (const change of changes) {
      const tick = (previous?.tick ?? 0) + 1;
      if (tick > lastReplayTick) throw new RangeError('Step limit reached. Restart to continue.');
      const inputs = { ...previous?.inputs, ...change };
      previous = observe(tick, (previous?.word ?? 0) & 7, inputs);
      pending.push(previous);
    }
    edges.length = restart ? 0 : cursor + 1;
    edges.push(...pending);
    if (edges.length > replayCapacity) edges.splice(0, edges.length - replayCapacity);
    cursor = edges.length - 1;
  }

  return Object.freeze({
    get current() { return edges[cursor]; },
    get cursor() { return cursor; },
    get length() { return edges.length; },
    get latest() { return edges.at(-1); },
    explainLed(tick = edges[cursor]?.tick) {
      if (!Number.isInteger(tick) || !edges.length) return undefined;
      return explainOutput(edges, tick - edges[0].tick);
    },
    seek(index) {
      if (!Number.isInteger(index) || index < 0 || index >= edges.length)
        throw new RangeError('Step outside the recording.');
      cursor = index;
    },
    restart() {
      commit([{ cellA: 1, cellB: 1, switchOn: true, image: 33 }], true);
    },
    step(changes = {}) {
      commit([changes]);
    },
    replace(image) {
      const changes = [{ switchOn: false, image }];
      if (edges[cursor].inputs.switchOn) changes.push({ switchOn: true });
      commit(changes);
    },
    recording() {
      if (!edges.length) throw new Error('No recorded steps.');
      return saveFlashlightReplay(edges, cursor);
    },
    restore(bytes) {
      const checked = readFlashlightReplay(bytes, observe);
      edges = checked.edges;
      cursor = checked.cursor;
      return new Set(edges.map((edge) => edge.inputs.image));
    },
  });
}

if (typeof module !== 'undefined') module.exports = { createFlashlightSession };
