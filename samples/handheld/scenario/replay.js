// Check the embedded recording once. File imports, edits and subsequent
// live steps remain under the ordinary viewer's manual controls.
(() => {
  try {
    const { wasm, media, inputs } = decodeEngine(unpack($('engine').textContent));
    const script = unpack($('buttonScript').textContent);
    const locations = readSignalOrigins(unpack($('boardOrigins').textContent));
    if (locations.signals.length !== trace.nodes.length ||
        locations.signals.some((signal, i) => signal.name !== trace.nodes[i].name))
      throw new Error('Signal origins differ from the recorded circuit');
    const replay = runButtonScenario(script, wasm, media, locations, (edge, before, after) => {
      const row = trace.edges[edge];
      const agrees = row?.edge === edge && before.every((value, i) => value === row.before[i])
        && after.every((value, i) => value === row.after[i]);
      if (!agrees) throw new Error('Handheld scenario differs at edge ' + edge);
    });
    const sameInputs = inputs.length === replay.inputs.length &&
      inputs.every((event, i) => event.every((value, j) => value === replay.inputs[i][j]));
    if (replay.edges !== trace.edges.length || !sameInputs)
      throw new Error('Handheld scenario differs from the recording');
    $('filename').textContent = 'Button scenario';
    $('filename').title = 'Original run verified against the Omega button script';
    document.title = 'Handheld button scenario · Fabrica';
    $('rate').value = '64';
  } catch (error) {
    notify('Scenario verification failed. ' + error.message);
  }
})();
