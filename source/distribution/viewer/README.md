# Circuit trace viewer

Open `index.html` in a browser and choose a binary `.ftrace` file, or drop it on the window. Files stay in the browser. A standalone HTML export opens its embedded trace immediately. When served over HTTP without an embedded trace, the viewer tries to load a sibling `example.ftrace` once.

Imported recordings open in playback mode. Standalone exports can also include a compiled circuit for experimenting with inputs and ROM contents. All changes stay in memory.

- **Board** shows signal groups and their connections. Each wire represents one signal reaching a group, even when several operations there read it. Hover for its name and value. Drag to pan, scroll to zoom, and press **F** to fit.
- **Logic** shows the selected signal between its operands and consumers. Select a connected signal to follow it or press **Esc** to return to the board.
- **Signals** lists every node, including those omitted from the board summaries. Press **/** to filter by name. Select a row to inspect its bits, operation and operands. Use the waveform icon to add or remove a signal from the six waveform slots.
- **Waveforms** shows one column per recorded edge. Click or drag across the plot to seek. Use the arrow keys to step, **Home** to rewind, **End** to jump to the last edge and **Space** to play or pause. Playback speed ranges from 1 to 64 recorded edges per second.

The phase switch changes signal values and waveforms. The panel always shows the recorded bitmap **after** the edge, with the most significant bit at the top left. A single-word panel opens on its first nonzero image if one exists. Rewind to see the entire startup sequence.

## Exploring instances

When names contain dots, **Signals** shows a tree. For example, `left.divider.phase` appears as `phase` under `left` → `divider`. Filtering uses the full name. Click an instance title on the board or the arrow beside its name in the tree to open it. Dashed blocks show signals connected across the boundary. Click a dashed block to visit the other scope.

Use the path above the diagram to jump to a parent. **Esc** backs out one level and **Board** returns to the root. The arrow beside the selected signal opens its containing instance, including from **Logic** and **RAM**. Navigation keeps the current edge, phase, waveform selection and input edits. Playback continues while you move between scopes.

## Inspecting RAM

Choose **RAM** to inspect a memory signal. Select a bank in the dropdown or choose a RAM signal in the sidebar. Click **Read address** or **Last write** to jump to that word. Larger memories also accept a decimal or hexadecimal address.

Each bank shows the contents at the selected phase. The read address is sampled before the edge. **Data out** shows the recorded output at the selected phase. On an edge that reads and writes the same address, the output receives the old value while the stored word changes to the new value.

Traces starting at edge 0 begin with zeroed memory. In later captures, **?** marks words whose values are unknown until a completed read or write establishes them. **Last write** only includes writes in the recording.

## RAM framebuffers

A framebuffer shows a monochrome image stored in RAM. For example, `--framebuffer screen 16 16` on the [handheld board](../../../samples/handheld/) displays the first 32 bytes of the `screen` RAM. Each row uses two bytes, with the most significant bit on the left. Click a pixel to inspect its word in **RAM**.

The viewer opens on the first complete nonblank frame, once every visible word has been written. For an incomplete recording it falls back to the first lit image, or the first edge if the screen stays blank. The panel always reflects storage after the selected edge, including writes on that edge. The signal value and waveform show the RAM read port in the selected phase. In partial captures unknown words appear gray.

A panel whose pixel count matches its signal width shows the signal directly. Larger panels require RAM. Each row must contain a whole number of words, and the image must fit in the bank starting at address zero. Words beyond the image remain available for other uses.

## Running a compiled circuit

When an export includes a WebAssembly module, the viewer replays the original inputs and ROM through it. The following controls appear only if every signal matches the recording before and after every edge.

- **Inputs** or **I** changes one or more input levels immediately before the selected edge, after any recorded drives. Enter wider values in decimal, hex (`0x`) or binary (`0b`). Choose **Run** to rerun the circuit from the start, keeping the cursor at the current edge. The new level holds until the next drive or edit for that input.
- A short amber line marks each edited edge on the timeline. Choose **Undo this edge** in the Inputs dialog to remove just those changes.
- **Load ROM** replaces the ROM with a raw binary of the same length. The circuit runs again with the current input edits.
- **Reset run** restores the original ROM and all recorded inputs.

## Embedding

The template contains two `application/octet-stream` script elements. Replace `null` in `id="trace"` with the base64-encoded FTR1 recording. The optional `id="engine"` element accepts an FEN1 companion generated by the compiler. Leave it as `null` for playback only. Each line is independently base64 encoded. The viewer decodes each nonempty line and concatenates the bytes before reading the [wire records](../../../wiki/design/trace.md).

The viewer accepts 1–10,000 consecutive edges, up to 256 signals of 1–32 bits each and a total of 4,096 RAM words. The file picker and drop target limit local recordings to 64 MiB.
