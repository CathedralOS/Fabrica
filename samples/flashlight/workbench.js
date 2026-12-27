function start(deviceBytes, directBytes) {
  const $ = (id) => document.getElementById(id);
  const text = (id, value) => {
    $(id).textContent = value;
  };
  const light = (id, on) => $(id).classList.toggle('on', !!on);
  const codes = ['Hold', 'Set', 'Clear', 'Toggle'];
  const cells = ['Removed', 'Seated', 'Reversed'];
  const hex = (n) => '0x' + n.toString(16).padStart(2, '0').toUpperCase();
  const edges = [];
  const view = { selected: 'led', xray: true, exploded: false };
  const scene = createScene($('scene'), pick);
  let cursor = -1,
    timer,
    advance,
    direct,
    signals;

  function load(bytes) {
    const module = new WebAssembly.Module(Uint8Array.from(atob(bytes), (ch) => ch.charCodeAt(0)));
    return new WebAssembly.Instance(module).exports;
  }

  function pause() {
    clearInterval(timer);
    timer = null;
    text('play', 'Run');
  }

  function fail(message) {
    pause();
    for (const id of ['power', 'rear', 'front', 'image', 'load', 'step', 'play', 'restart'])
      $(id).disabled = true;
    $('status').classList.add('failed');
    text('status', 'Check failed');
    $('result').classList.add('failed');
    text('result', message);
  }

  // Commit only when both compilers agree. Restore the selected edge's
  // two registers before stepping so a new event can fork the recording.
  function commit(changes) {
    if ($('power').disabled) return;
    const previous = edges[cursor];
    const inputs = { ...previous?.inputs, ...changes };
    const { cellA, cellB, switchOn, image } = inputs;
    const retained = (previous?.word ?? 0) & 7;
    let word;
    try {
      word = advance(retained, cellA, cellB, +switchOn, image);
      if (word < 0 || word > 255) return fail('The device rejected this edge.');
      signals.set([(word >> 4) & 1, image, retained & 3, retained >> 2]);
      direct.step();
      const [power, , pc, pin, led, reset] = signals;
      // Bits 5 and 6 describe contacts, which live outside the circuit.
      const observed = pc | (pin << 2) | (led << 3) | (power << 4) | (reset << 7);
      if (observed !== (word & 0x9f)) return fail('Controller mismatch at edge ' + (cursor + 2));
    } catch {
      return fail('WebAssembly execution failed.');
    }
    ++cursor;
    edges.length = cursor;
    edges.push({ inputs, word, executed: retained & 3, tick: (previous?.tick ?? 0) + 1 });
    text('status', 'Wasm outputs agree');
    if (edges.length > 4096) {
      edges.shift();
      --cursor;
    }
    render();
  }

  function pick(part) {
    view.selected = part;
    if (part === 'switch' && !$('power').disabled) togglePower();
    else render();
  }

  function inspect(edge, powered, lit, opcode) {
    const { cellA, cellB, switchOn } = edge.inputs;
    const causes = [];
    if (!switchOn) causes.push('switch open');
    for (const [name, value] of [
      ['rear', cellA],
      ['front', cellB],
    ]) {
      if (value !== 1) causes.push(name + ' cell ' + cells[value].toLowerCase());
    }
    const why = 'Power blocked — ' + causes.join(', ') + '. Reset clears the pin and PC.';
    const instruction =
      'Slot ' +
      edge.executed +
      ' executed ' +
      codes[opcode] +
      '. Pin is ' +
      (edge.word & 4 ? 'high.' : 'low.');
    const path = 'Both cells are seated correctly and the switch is closed.';
    const details = {
      led: [lit ? 'LED on' : 'LED off', powered ? instruction : why],
      controller: [powered ? 'Running · PC ' + (edge.word & 3) : 'In reset', powered ? instruction : why],
      switch: [switchOn ? 'Closed' : 'Open', powered ? path : why],
      contacts: [powered ? 'Path closed' : 'Path blocked', powered ? path : why],
      cellA: ['Rear · ' + cells[cellA], powered ? path : why],
      cellB: ['Front · ' + cells[cellB], powered ? path : why],
      housing: [
        'Two-piece enclosure',
        'Concept geometry. Open Fit for the dimensioned barrel and cap prototype.',
      ],
    };
    const [reading, reason] = details[view.selected];
    $('selection').value = view.selected;
    text('reading', reading);
    light('reading', view.selected === 'led' ? lit : powered);
    text('reason', reason);
  }

  function render() {
    const edge = edges[cursor];
    const { cellA, cellB, switchOn, image } = edge.inputs;
    const powered = !!(edge.word & 16),
      lit = !!(edge.word & 8);
    scene.update({ ...view, cellA, cellB, switchOn, powered, lit });
    $('switchState').textContent = switchOn ? 'Switch closed' : 'Switch open';
    $('power').setAttribute('aria-checked', switchOn);
    for (const [id, value] of [
      ['rear', cellA],
      ['front', cellB],
    ]) {
      $(id).value = value;
      $(id).previousElementSibling.className = ['battery empty', 'battery', 'battery reversed'][value];
    }
    $('image').value = image;
    text('hex', hex(image));
    const op = (i) => (image >> (2 * i)) & 3;
    for (const [i, slot] of [...$('instructions').children].entries()) {
      slot.textContent = codes[op(i)];
      slot.classList.toggle('current', powered && i === edge.executed);
    }
    text(
      'result',
      powered
        ? 'Executed slot ' + edge.executed + ' · next ' + (edge.word & 3)
        : 'Reset held · no instruction executed',
    );
    text('rail', powered ? 'Available' : 'Blocked');
    light('rail', powered);
    for (const [id, value] of [
      ['reset', edge.word >> 7],
      ['pc', edge.word & 3],
      ['pin', (edge.word >> 2) & 1],
      ['led', +lit],
    ]) {
      text(id, id === 'led' ? (lit ? 'On' : 'Off') : value);
      light(id, value);
    }
    text('tick', edge.tick + ' / ' + edges.at(-1).tick);
    $('seek').max = edges.length;
    $('seek').value = cursor + 1;
    $('back').disabled = !cursor;
    inspect(edge, powered, lit, op(edge.executed));
    $('output').classList.toggle('live', lit);
    $('registers').textContent = powered
      ? 'PC ' + (edge.word & 3) + '   PIN ' + ((edge.word >> 2) & 1)
      : 'RESET';
    $('blade').setAttribute('d', switchOn ? 'M222 98H294' : 'M222 98L287 71');
    $('diagram').querySelector('.wire').classList.toggle('live', powered);
    for (const part of $('diagram').querySelectorAll('[data-part]')) {
      const key = part.dataset.part;
      part.classList.toggle('selected', key === view.selected);
      part.classList.toggle('light', key === 'led' && lit);
      if (key === 'cellA' || key === 'cellB') {
        const cell = edge.inputs[key];
        part.classList.toggle('fault', cell !== 1);
        part
          .querySelector('path')
          .setAttribute(
            'd',
            ['M0 0v2m0 8v24', 'M-26 0H26M-12 10H12M0 10V34', 'M-12 0H12M-26 10H26M0 10V34'][cell],
          );
      }
    }
  }

  function togglePower() {
    view.selected = 'switch';
    commit({ switchOn: !edges[cursor].inputs.switchOn });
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
  function restart() {
    pause();
    cursor = -1;
    commit({ cellA: 1, cellB: 1, switchOn: true, image: 33 });
  }
  function replace(image) {
    // Changing the image is a power cycle. Keep both events for inspection.
    pause();
    const restore = edges[cursor].inputs.switchOn;
    commit({ switchOn: false, image });
    if (restore && !$('power').disabled) commit({ switchOn: true });
  }
  function schematic(show) {
    $('diagram').hidden = !show;
    $('scene').hidden = show;
    $('assembly').setAttribute('aria-pressed', !show);
    $('circuit').setAttribute('aria-pressed', show);
    for (const id of ['xray', 'explode', 'home']) $(id).disabled = show;
    text(
      'hint',
      show
        ? 'Ideal supply · Click the switch to toggle power'
        : 'Drag to orbit · Scroll to zoom · Click a part',
    );
  }

  $('source').onclick = () => document.querySelector('dialog').showModal();
  $('close').onclick = () => document.querySelector('dialog').close();
  try {
    const device = load(deviceBytes);
    advance = device.advance;
    setupFit($('fit'), (gap) => evaluateHousing(device.measure, gap), print3mf);
    $('fit').addEventListener('click', pause);
    $('fit').disabled = false;
    direct = load(directBytes);
    direct.init();
    signals = new Uint32Array(direct.memory.buffer, 0, 6);
  } catch {
    return fail('Could not load both WebAssembly modules.');
  }

  for (let i = 0; i < 4; ++i) $('instructions').append(document.createElement('span'));
  for (const [id, key] of [
    ['rear', 'cellA'],
    ['front', 'cellB'],
  ]) {
    cells.forEach((label, i) => $(id).add(new Option(label, i)));
    $(id).onchange = () => {
      view.selected = key;
      commit({ [key]: +$(id).value });
    };
  }
  for (const part of document.querySelectorAll('[data-part]')) part.onclick = () => pick(part.dataset.part);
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
  $('selection').onchange = () => {
    view.selected = $('selection').value;
    render();
  };
  $('power').onclick = togglePower;
  $('image').onchange = () => replace(+$('image').value);
  $('load').onclick = () => {
    pause();
    $('file').click();
  };
  $('file').onchange = async () => {
    const file = $('file').files[0];
    if (!file) return;
    $('file').value = '';
    if (file.size !== 1) return text('result', 'Expected one byte. Image unchanged.');
    let image;
    try {
      image = new Uint8Array(await file.arrayBuffer())[0];
    } catch {
      return text('result', 'Read failed. Image unchanged.');
    }
    if (!$('image').querySelector('option[value="' + image + '"]')) {
      $('image').add(new Option('Local ' + hex(image), image));
    }
    replace(image);
  };
  $('assembly').onclick = () => schematic(false);
  $('circuit').onclick = () => schematic(true);
  $('step').onclick = () => {
    pause();
    next();
  };
  $('back').onclick = () => seek(cursor - 1);
  $('seek').oninput = () => seek(+$('seek').value - 1);
  $('restart').onclick = restart;
  $('play').onclick = () => {
    if (timer) return pause();
    text('play', 'Pause');
    timer = setInterval(next, 380);
  };
  restart();
}
