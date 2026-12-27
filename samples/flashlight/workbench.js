function start(deviceBytes, directBytes, catalogBytes, originBytes) {
  const $ = (id) => document.getElementById(id);
  const text = (id, value) => {
    $(id).textContent = value;
  };
  const hex = (n) => '0x' + n.toString(16).padStart(2, '0').toUpperCase();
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
  const device = load(deviceBytes);
  const scene = createScene(device, $('scene'), pick, (looking, speed, keys) => {
    const flying = looking || keys.size > 0;
    $('shortcuts').hidden = flying;
    $('flight').hidden = !flying;
    if (!flying) return;
    $('speed').hidden = !looking;
    if (looking) text('speed', 'Wheel · ' + Number(speed.toFixed(2)) + '×');
    for (const key of $('flight').querySelectorAll('kbd'))
      key.classList.toggle('active', keys.has(key.textContent.toLowerCase()));
  });
  let locked = false,
    notice = '';
  let session, timer;
  // Do not let a slow file read replace an intervening user action.
  let request = 0;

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
    for (const id of ['step', 'play', 'restart', 'openReplay']) $(id).disabled = true;
    $('status').classList.add('failed');
    text('status', 'Check failed');
    $('error').hidden = false;
    text('error', message);
    if (session?.current) render();
  }

  function replayMessage(message, error = false) {
    $('replayStatus').toggleAttribute('data-error', error);
    text('replayStatus', message);
  }

  function change(action) {
    if (locked) return;
    request++;
    notice = '';
    replayMessage('');
    try {
      action();
    } catch (error) {
      if (!(error instanceof RangeError)) return fail(error.message);
      pause();
      $('recording').hidden = false;
      $('replay').setAttribute('aria-expanded', true);
      replayMessage(error.message, true);
      return render();
    }
    text('status', 'Wasm outputs agree');
    render();
  }

  function commit(changes) {
    change(() => session.step(changes));
  }

  function select(id, reveal = true, field) {
    view.selected = id;
    if (reveal && !$('diagram').hidden) diagram.reveal(id);
    render(field);
  }

  function pick(id) {
    select(id);
    if (id === 'switch') dispatch('power', !session.current.inputs.switchOn);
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
      case 'follow':
        pause();
        if (value.owner) return select(value.owner, true, value);
        replay(true);
        return seek(session.cursor - (session.current.tick - value.tick));
      case 'fit':
        return $('fit').click();
      default:
        throw new Error('Unknown component command');
    }
  }

  function render(field) {
    const edge = session.current;
    if (!edge) return;
    const state = flashlightObservation(edge, programs, notice, session.explainLed());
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
    details(parts.get(view.selected), state, locked, field);
    if (!$('diagram').hidden) diagram.update(view.selected, state);
    text('tick', edge.tick + ' / ' + session.latest.tick);
    $('seek').max = session.length;
    $('seek').value = session.cursor + 1;
    $('back').disabled = !session.cursor;
    const latest = session.cursor === session.length - 1;
    $('latest').disabled = latest;
    $('replayHint').hidden = latest;
    $('seek').setAttribute('aria-valuetext', 'Step ' + edge.tick);
  }

  function seek(index) {
    pause();
    request++;
    session.seek(index);
    render();
  }
  function next() {
    if (session.cursor + 1 === session.length) commit({});
    else {
      request++;
      session.seek(session.cursor + 1);
      render();
    }
  }
  function replay(open) {
    pause();
    $('recording').hidden = !open;
    $('replay').setAttribute('aria-expanded', open);
    if (!open && session.length) seek(session.length - 1);
  }
  function restart() {
    pause();
    change(() => session.restart());
    if (!locked) replay(false);
  }
  function replace(image) {
    // Changing the image is a power cycle. Keep both events for inspection.
    pause();
    change(() => session.replace(image));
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
    setupFit($('fit'), (gap) => evaluateHousing(device.measure, gap), print3mf);
    $('fit').addEventListener('click', pause);
    $('fit').disabled = false;
    session = createFlashlightSession(device, load(directBytes), properties, (fields, query) =>
      readProperties(fields, query),
    );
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
  function addProgram(image) {
    if (!programs.has(image)) programs.set(image, 'Local ' + hex(image));
  }
  $('saveReplay').onclick = () => {
    pause();
    const blob = new Blob([session.recording()], { type: 'application/octet-stream' });
    const link = document.createElement('a');
    link.download = 'flashlight.flr';
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  $('openReplay').onclick = () => {
    pause();
    $('replayFile').click();
  };
  $('replayFile').onchange = async () => {
    const file = $('replayFile').files[0];
    if (!file || locked) return;
    $('replayFile').value = '';
    pause();
    const id = ++request;
    replayMessage('');
    try {
      if (file.size > replayByteLimit) throw new Error('Replay too large.');
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (id !== request || locked) return;
      const images = session.restore(bytes);
      for (const image of images) addProgram(image);
    } catch (error) {
      if (id === request) replayMessage(error.message + ' Recording unchanged.', true);
      return;
    }
    notice = '';
    replayMessage('Verified ' + session.length + (session.length === 1 ? ' step.' : ' steps.'));
    render();
  };
  $('file').onchange = async () => {
    const file = $('file').files[0];
    if (!file || locked) return;
    $('file').value = '';
    const id = ++request;
    if (file.size !== 1) return rejectFile('Expected one byte. Image unchanged.');
    let image;
    try {
      image = new Uint8Array(await file.arrayBuffer())[0];
    } catch {
      if (id === request) rejectFile('Read failed. Image unchanged.');
      return;
    }
    if (id !== request || locked) return;
    addProgram(image);
    replace(image);
  };
  $('assembly').onclick = () => schematic(false);
  $('circuit').onclick = () => schematic(true);
  $('step').onclick = () => {
    pause();
    next();
  };
  $('replay').onclick = () => replay($('recording').hidden);
  $('latest').onclick = () => seek(session.length - 1);
  $('back').onclick = () => seek(session.cursor - 1);
  $('seek').oninput = () => seek(+$('seek').value - 1);
  $('restart').onclick = restart;
  $('play').onclick = () => {
    if (timer) return pause();
    request++;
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
    recording: session.recording,
    explainLed: session.explainLed,
    inspect() {
      const { tick, inputs, values } = session.current;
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
