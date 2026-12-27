function start(deviceBytes, directBytes, catalogBytes, originBytes) {
  const $ = (id) => document.getElementById(id);
  const text = (id, value) => {
    $(id).textContent = value;
  };
  const hex = (n) => '0x' + n.toString(16).padStart(2, '0').toUpperCase();
  const edges = [];
  const decode = (bytes) => Uint8Array.from(atob(bytes), (ch) => ch.charCodeAt(0));
  const { components, properties } = readInspectionCatalog(decode(catalogBytes));
  const origins = readSignalOrigins(decode(originBytes));
  const sources = $('sources');
  sources.querySelector('[data-file="controller.fab"]').textContent = origins.files[0].source;
  const reading = sources.querySelector('[data-file="readings/reading.omg"]').textContent;
  const locate = flashlightLocations(properties, origins, reading);
  const openSource = createSourceView(sources);
  const root = flashlightComponents(components, properties);
  const project = indexComponents(root, flashlightSchematics());
  const parts = project.components;
  const programs = new Map([
    [33, 'Blink'],
    [1, 'Steady'],
    [255, 'Fast blink'],
    [9, 'Short pulse'],
  ]);
  const view = { selected: root.id, xray: true, exploded: false };
  const outline = createOutliner($('outline'), [root], select);
  const details = createDetails($('details'), dispatch, ({ owner, key, label }) => {
    const { reader, signal } = locate(owner, key);
    const sites = [['Omega reading', reader]];
    if (signal) sites.unshift(['Signal', signal]);
    pause();
    openSource(parts.get(owner).label + ' · ' + label, sites);
  });
  const diagram = createSchematic($('diagram'), project, (id) => select(id, false));
  const scene = createScene($('scene'), pick, (flying, speed, keys) => {
    $('shortcuts').hidden = flying;
    $('flight').hidden = !flying;
    if (!flying) return;
    text('speed', 'Wheel · ' + Number(speed.toFixed(2)) + '×');
    for (const key of $('flight').querySelectorAll('kbd'))
      key.classList.toggle('active', keys.has(key.textContent.toLowerCase()));
  });
  let locked = false,
    notice = '';
  let cursor = -1,
    timer,
    advance,
    read,
    direct,
    signals;

  function load(bytes) {
    const module = new WebAssembly.Module(decode(bytes));
    return new WebAssembly.Instance(module).exports;
  }

  function pause() {
    clearInterval(timer);
    timer = null;
    text('play', 'Run');
  }

  function fail(message) {
    pause();
    locked = true;
    for (const id of ['step', 'play', 'restart']) $(id).disabled = true;
    $('status').classList.add('failed');
    text('status', 'Check failed');
    $('error').hidden = false;
    text('error', message);
    if (edges[cursor]) render();
  }

  // Commit only when both compilers agree. Restore the selected edge's
  // two registers before stepping so a new event can fork the recording.
  function commit(changes, restart = false) {
    if (locked) return;
    notice = '';
    const previous = restart ? undefined : edges[cursor];
    const tick = (previous?.tick ?? 0) + 1;
    const inputs = { ...previous?.inputs, ...changes };
    const { cellA, cellB, switchOn, image } = inputs;
    const prior = previous?.values.controller;
    const retained = prior ? prior.pc | (prior.pin << 2) : 0;
    let word, values;
    try {
      word = advance(retained, cellA, cellB, +switchOn, image);
      if (word < 0 || word > 255) return fail('The device rejected this edge.');
      values = readProperties(properties, (selector) => read(selector, word, cellA, cellB, +switchOn, image));
      signals.set([values.supply.powered, image, retained & 3, retained >> 2]);
      direct.step();
      const [power, , pc, pin, led, reset] = signals;
      // Keep the independent circuit comparison against the original word
      // even if a property descriptor points to a different valid selector.
      const observed = pc | (pin << 2) | (led << 3) | (power << 4) | (reset << 7);
      if (observed !== (word & 0x9f)) return fail('Controller mismatch at edge ' + tick);
      const controller = values.controller;
      const inputsMatch =
        values.cellA.position === cellA && values.cellB.position === cellB &&
        values.firmware.image === image && values.switch.closed === +switchOn;
      const outputsMatch =
        pc === controller.pc && pin === controller.pin && led === values.led.lit &&
        reset === controller.reset && power === values.supply.powered;
      const registersMatch =
        values.pcRegister.pc === pc && values.pinRegister.pin === pin && values.pcRegister.reset === reset;
      if (!inputsMatch || !outputsMatch || !registersMatch) return fail('Property mismatch at edge ' + tick);
    } catch (error) {
      return fail('Observation failed at edge ' + tick + '. ' + error.message);
    }
    cursor = restart ? 0 : cursor + 1;
    edges.length = cursor;
    edges.push({ inputs, values, executed: retained & 3, tick });
    text('status', 'Wasm outputs agree');
    if (edges.length > 4096) {
      edges.shift();
      --cursor;
    }
    render();
  }

  function select(id, reveal = true) {
    view.selected = id;
    if (reveal && !$('diagram').hidden) diagram.reveal(id);
    render();
  }

  function pick(id) {
    select(id);
    if (id === 'switch') dispatch('power', !edges[cursor].inputs.switchOn);
  }

  function dispatch(command, value) {
    if (locked) return;
    switch (command) {
      case 'power':
        return commit({ switchOn: value });
      case 'cellA':
      case 'cellB':
        return commit({ [command]: Number(value) });
      case 'image':
        return replace(Number(value));
      case 'load':
        pause();
        return $('file').click();
      case 'firmware':
        return select('firmware');
      case 'fit':
        return $('fit').click();
      default:
        throw new Error('Unknown component command');
    }
  }

  function render() {
    const edge = edges[cursor];
    if (!edge) return;
    const state = flashlightObservation(edge, programs, notice);
    const { cellA, cellB, switchOn, powered, lit } = state;
    const internal = project.parentOf(view.selected) === 'controller';
    scene.update({
      ...view,
      selected: internal ? 'controller' : view.selected,
      cellA,
      cellB,
      switchOn,
      powered,
      lit,
    });
    outline.select(view.selected);
    details(parts.get(view.selected), state, locked);
    if (!$('diagram').hidden) diagram.update(view.selected, state);
    text('tick', edge.tick + ' / ' + edges.at(-1).tick);
    $('seek').max = edges.length;
    $('seek').value = cursor + 1;
    $('back').disabled = !cursor;
    const latest = cursor === edges.length - 1;
    $('latest').disabled = latest;
    $('replayHint').hidden = latest;
    $('seek').setAttribute('aria-valuetext', 'Step ' + edge.tick);
  }

  function seek(index) {
    pause();
    cursor = index;
    render();
  }
  function next() {
    if (cursor + 1 === edges.length) commit({});
    else {
      ++cursor;
      render();
    }
  }
  function replay(open) {
    pause();
    $('recording').hidden = !open;
    $('replay').setAttribute('aria-expanded', open);
    if (!open && edges.length) seek(edges.length - 1);
  }
  function restart() {
    pause();
    commit({ cellA: 1, cellB: 1, switchOn: true, image: 33 }, true);
    if (!locked) replay(false);
  }
  function replace(image) {
    // Changing the image is a power cycle. Keep both events for inspection.
    pause();
    const restore = edges[cursor].inputs.switchOn;
    commit({ switchOn: false, image });
    if (restore && !locked) commit({ switchOn: true });
  }
  function schematic(show) {
    $('diagram').hidden = !show;
    $('scene').hidden = show;
    $('assembly').setAttribute('aria-pressed', !show);
    $('circuit').setAttribute('aria-pressed', show);
    $('xray').parentElement.hidden = show;
    if (show) diagram.reveal(view.selected);
    render();
  }

  $('source').onclick = () => {
    pause();
    openSource();
  };
  $('help').onclick = () => $('controls').showModal();
  $('dismiss').onclick = () => $('controls').close();
  try {
    const device = load(deviceBytes);
    advance = device.advance;
    read = device.read;
    setupFit($('fit'), (gap) => evaluateHousing(device.measure, gap), print3mf);
    $('fit').addEventListener('click', pause);
    $('fit').disabled = false;
    direct = load(directBytes);
    direct.init();
    signals = new Uint32Array(direct.memory.buffer, 0, 6);
  } catch {
    return fail('Could not load both WebAssembly modules.');
  }

  for (const [id, key] of [
    ['xray', 'xray'],
    ['explode', 'exploded'],
  ]) {
    $(id).onclick = () => {
      view[key] = !view[key];
      $(id).setAttribute('aria-pressed', view[key]);
      render();
    };
  }
  $('home').onclick = () => scene.resetView();
  $('frame').onclick = () => scene.focusSelection();
  function rejectFile(message) {
    notice = message;
    render();
  }
  $('file').onchange = async () => {
    const file = $('file').files[0];
    if (!file) return;
    $('file').value = '';
    if (file.size !== 1) return rejectFile('Expected one byte. Image unchanged.');
    let image;
    try {
      image = new Uint8Array(await file.arrayBuffer())[0];
    } catch {
      return rejectFile('Read failed. Image unchanged.');
    }
    if (!programs.has(image)) programs.set(image, 'Local ' + hex(image));
    replace(image);
  };
  $('assembly').onclick = () => schematic(false);
  $('circuit').onclick = () => schematic(true);
  $('step').onclick = () => {
    pause();
    next();
  };
  $('replay').onclick = () => replay($('recording').hidden);
  $('latest').onclick = () => seek(edges.length - 1);
  $('back').onclick = () => seek(cursor - 1);
  $('seek').oninput = () => seek(+$('seek').value - 1);
  $('restart').onclick = restart;
  $('play').onclick = () => {
    if (timer) return pause();
    text('play', 'Pause');
    timer = setInterval(next, 380);
  };
  restart();
  if (locked) return;
  // Programmatic inspection is a snapshot. It exposes no mutable storage
  // or commands and never changes selection or moves the time cursor.
  return Object.freeze({
    components,
    properties,
    locate,
    inspect() {
      const { tick, inputs, values } = edges[cursor];
      return Object.freeze({
        tick,
        ...inputs,
        values,
        pc: values.controller.pc,
        pin: values.controller.pin,
        led: !!values.led.lit,
        powered: !!values.supply.powered,
        reset: values.controller.reset,
      });
    },
  });
}
