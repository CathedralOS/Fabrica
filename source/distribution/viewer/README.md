# Circuit trace viewer

Open `index.html` in a browser and choose a `fabrica-trace-1` JSON file, or drop it on the window. Files stay in the browser. A standalone HTML export opens its embedded trace immediately. When served over HTTP without an embedded trace, the viewer tries to load a sibling `example.json` once.

Plain JSON files open in playback mode. Standalone exports can also include a compiled circuit for experimenting with inputs and ROM contents. All changes stay in memory.

- **Board** shows signal groups and their connections. Each wire represents one signal reaching a group, even when several operations there read it. Hover for its name and value. Drag to pan, scroll to zoom, and press **F** to fit.
- **Logic** shows the selected signal between its operands and consumers. Select a connected signal to follow it or press **Esc** to return to the board.
- **Signals** lists every node, including those omitted from the board summaries. Press **/** to filter by name. Select a row to inspect its bits, operation and operands. Use the waveform icon to add or remove a signal from the six waveform slots.
- **Waveforms** shows one column per recorded edge. Click or drag across the plot to seek. Use the arrow keys to step, **Home** to rewind, **End** to jump to the last edge and **Space** to play or pause. Playback speed is measured in recorded edges per second.

The phase switch changes signal values and waveforms. The panel always shows the recorded bitmap **after** the edge, with the most significant bit at the top left. A trace with a panel opens on its first nonzero image if one exists. Rewind to see the entire startup sequence.

## Running a compiled circuit

When an export includes a WebAssembly module, the viewer replays the original inputs and ROM through it. The following controls appear only if every signal matches the recording before and after every edge.

- **Inputs** or **I** changes one or more input levels immediately before the selected edge, after any recorded drives. Enter wider values in decimal, hex (`0x`) or binary (`0b`). Choose **Run** to rerun the circuit from the start, keeping the cursor at the current edge. The new level holds until the next drive or edit for that input.
- A short amber line marks each edited edge on the timeline. Choose **Undo this edge** in the Inputs dialog to remove just those changes.
- **Load ROM** replaces the ROM with a raw binary of the same length. The circuit runs again with the current input edits.
- **Reset run** restores the original ROM and all recorded inputs.

## Embedding

The template contains one `<script type="application/json" id="trace">null</script>` marker. Replace only `null` with the serialized trace. Escape literal `<` characters in the serialized JSON as `\u003c` before insertion so a string cannot terminate the script element.

The adjacent `id="engine"` script accepts a trusted compiler payload with `wasm` and `media` byte arrays and `inputs` triples of edge, signal index and value. Leave it as `null` for playback only. The viewer ignores engine data in imported traces.

The viewer expects consecutive edge numbers and dense before and after arrays in node order. It accepts up to 256 signals of 1–32 bits each. The local file picker and drop target limit JSON files to 64 MiB.
