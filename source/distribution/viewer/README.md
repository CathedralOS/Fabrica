# Circuit trace viewer

Open `index.html` in a browser and choose a binary `.ftrace` file, or drop it on the window. Files stay in the browser. A standalone HTML export opens its embedded trace immediately. When served over HTTP without an embedded trace, the viewer tries to load a sibling `example.ftrace` once.

Imported recordings open in playback mode. Standalone exports can also include a compiled circuit for experimenting with inputs and ROM contents. Changes stay in memory until you save a recording.

- **Board** shows signal groups and their connections. Each wire represents one signal reaching a group, even when several operations there read it. Hover for its name and value. Drag to pan, scroll to zoom, and press **F** to fit.
- **Logic** shows the selected signal between its operands and consumers. Select a connected signal to follow it or press **Esc** to return to the board.
- **Signals** lists every node, including those omitted from the board summaries. Press **/** to filter by name or enter a zero-based index such as `#914`. Select a row to inspect its bits, operation and operands. On boards over 256 signals the inspector also shows the signal index. Use the waveform icon to add or remove a signal from the six waveform slots.
- **Waveforms** shows one column per recorded edge. Click or drag across the plot to seek. Use the arrow keys to step, **Home** to rewind, **End** to jump to the last edge and **Space** to play or pause. Playback speed ranges from 1 to 64 recorded edges per second.

The phase switch changes signal values and waveforms. The panel always shows the recorded bitmap **after** the edge, with the most significant bit at the top left. A single-word panel opens on its first nonzero image if one exists. Rewind to see the entire startup sequence.

For bus wiring, the inspector shows operands in source order. On a four-bit output, `SLICE data 3` selects bits 6 through 3 of `data`. Bit 0 is the least significant bit. **Logic** shows this as `[6:3]`. For `CONCAT hi lo`, the first operand supplies the high bits and the second supplies the low bits. Click either operand to inspect its source.

## Signal breakpoints

Open the [sprite board](../../../samples/sprites/README.md). At the first picture, press **B** or choose **Breakpoint** beside **Waveforms**. Enter `collision`, choose **Before edge** and **Rises**, then **Set breakpoint**. Press **]** to jump to edge 890. The ship and diamond masks overlap for one pixel. Press **]** again for edge 898 or **[** to go back.

![The collision signal at edge 890 with both sprite masks and the next matching edge marked above the waveforms](breakpoint.png)

- **Equals** checks the value at each edge. Use decimal, hexadecimal (`0x`) or binary (`0b`). Consecutive equal values each count as a match.
- **Changes** compares consecutive samples of the same signal in the same phase. **Rises** and **Falls** restrict that comparison to 0 → 1 and 1 → 0 on a one-bit signal. Edge zero has no previous value. A saved segment includes the preceding sample for this comparison.
- **Before edge** shows the settled values that drove the write or register update. **After edge** shows the result. Either way, the clock edge completes. For example, `collision` first rises after edge 889 and is still high before edge 890.

The arrows beside the breakpoint search strictly earlier or later samples in the available history. They never wrap or advance the live clock. The waveform ruler marks matches even when the signal has no waveform slot.

**Play** stops at the next match even if several edges pass between redraws. Starting playback from the end restarts at the first edge and checks it too. In **Live mode**, **Run** resumes from the newest simulated edge and pauses immediately after the next matching edge. The viewer selects the matching signal and phase. For example, start live mode at edge 255 with the breakpoint above, then hold **D** and choose **Run** to stop at edge 890.

One condition is active at a time. Press **B** to change or clear it. Input edits, ROM swaps and switching live mode on or off retain the condition. Opening a different recording clears it. Breakpoints stay in the viewer session. The [CLI](../../../wiki/design/trace.md#stop-at-a-signal) can also end a capture at a condition.

## Exploring instances

When names contain dots, **Signals** shows a tree. For example, `left.divider.phase` appears as `phase` under `left` → `divider`. Filtering uses the full name. Click an instance title on the board or the arrow beside its name in the tree to open it. Dashed blocks show signals connected across the boundary. Click a dashed block to visit the other scope.

When eight or more sibling instances share a scope, the board groups them and shows one signal per instance for the first 16. Click a signal in this group to open its instance. For example, open `grid` in the [Life sample](../../../samples/life/) and choose `r15.next` to inspect the last row. The signal tree always lists every instance.

Use the path above the diagram to jump to a parent. **Esc** backs out one level and **Board** returns to the root. The arrow beside the selected signal opens its containing instance, including from **Logic** and **RAM**. Navigation keeps the current edge, phase, waveform selection and input edits. Playback continues while you move between scopes.

## Inspecting RAM

Choose **RAM** to inspect a memory signal. Select a bank in the dropdown or choose a RAM signal in the sidebar. Click **Read address** or **Last write** to jump to that word. Larger memories also accept a decimal or hexadecimal address. Addresses start at zero in each bank. If four banks use 16-bit addresses, each has a separate word at `0xFFFF`.

Each bank shows the contents at the selected phase. The read address is sampled before the edge. **Data out** shows the recorded output at the selected phase. On an edge that reads and writes the same address, the output receives the old value while the stored word changes to the new value.

Select a word to find its most recent write through the selected phase. Choose **Data out** to trace the output instead. **Before edge** uses the preceding edge’s read address. **After edge** uses the current edge’s read address. In both cases the search ends just before the read. Choose **Go to write** to inspect the write data in **Logic** before that write commits. **Last write** covers the whole bank and may refer to another address.

Traces starting at edge 0 begin with zeroed memory. Saved segments include all memory contents before the first visible edge. **Last write** shows the most recent write in the file, including the preceding edge if it wrote to this bank. In older partial captures without a snapshot, **?** marks unknown words until a completed read or write establishes them.

The standalone viewer exposes the same query to browser scripts. Calling it leaves the cursor, selected signal and memory page unchanged.

```js
ramOrigin('screen', 255, 'after')    // Output 0x1C from the write at edge 16
ramOrigin('screen', 255, 'after', 2) // Stored byte 0xE3 from the write at edge 255
```

Pass a RAM signal name or index, a retained absolute edge, a phase and optionally a word address. The result includes `address`, `value`, `readEdge`, `writeEdge`, `dataSignal` and `kind`. Unavailable fields are null. The viewer offers a jump only for a retained `write`. Other results distinguish an established `earlier` write outside the window, an `initial` zero, an `unknown` origin and a `conflict` between the recorded read and its source. A snapshot can establish the value without identifying the writer. With the original circuit, ROM and inputs, [replay from power-on](../../../wiki/design/trace.md#trace-a-ram-value) to find an earlier write.

## RAM framebuffers

A framebuffer shows a monochrome image stored in RAM. For example, `--framebuffer screen 16 16` on the [handheld board](../../../samples/handheld/) displays the first 32 bytes of the `screen` RAM. Each row uses two bytes, with the most significant bit on the left. Choose **Display** to fit the image to the workspace. Click a pixel to pause and inspect its committed word in **RAM**. This selects **After edge** to match the image.

Saved segments open at their first visible edge. The timeline uses absolute edge numbers and gives longer labels more space. Try the [scroll wrap recording](../../../samples/interrupts/README.md#inspect-a-scroll-wrap) to inspect a frame near edge 65535. For a full recording, the viewer opens on the first complete nonblank frame, once every visible word has been written. For an incomplete recording it falls back to the first lit image, or the first edge if the screen stays blank. The panel always reflects storage after the selected edge, including writes on that edge. The signal value and waveform show the RAM read port in the selected phase. In partial captures unknown words appear gray.

For monochrome displays, a panel whose pixel count matches its signal width shows the signal directly. Larger monochrome panels require RAM. Each row must contain a whole number of words, and the image must fit in the bank starting at address zero. Words beyond the image remain available for other uses.

## Color displays

A [raster display](../../../wiki/design/trace.md#sampling-a-color-display) samples BGR555 color, X, Y and enable together before the clock commits. The picture shows the result after the selected edge in either inspector phase. The first four waveform choices are the color and its three control pins when they are distinct.

Try the [color test card](../../../samples/gba_lcd/README.md#inspect-a-color-pixel). Click a pixel to pause and inspect the last recorded edge that supplied it. The viewer selects the color signal and switches to **Before edge**. If the current recording has no write to that pixel through the selected edge, the viewer stays in place and shows a notice.

When the color signal is a RAM output, open **RAM** after clicking a pixel to see which read supplied the sample. For example, in the [framebuffer sample](../../../samples/framebuffer/) the panel samples pixel (34, 0) at edge 139. The read at edge 138 returned the word written at edge 34.

Raster recordings with at least 16,384 pixels open in **Display** and default to **Fast** in live mode. Use **Board** to see the circuit connections. Rewinding rebuilds the image from the beginning of the retained history, so later writes never leak into earlier pictures.

## Running a compiled circuit

When an export includes a WebAssembly module, the viewer replays the original inputs and ROM through it. The following controls appear only if every signal matches the recording before and after every edge.

- **Inputs** or **I** changes one or more input levels immediately before the selected edge, after any recorded drives. Enter wider values in decimal, hex (`0x`) or binary (`0b`). Choose **Run** to rerun the circuit from the start, keeping the cursor at the current edge. The new level holds until the next drive or edit for that input.
- A short amber line marks each edited edge on the timeline. Choose **Undo this edge** in the Inputs dialog to remove just those changes.
- **Load ROM** replaces the ROM with a raw binary of the same length. The circuit runs again with the current input edits. Every ROM port must use the same 1–16 bit address width. A cartridge must supply exactly one byte per address, including addresses that the recording never reads. For example, a 16-bit address requires 65,536 bytes.
- **Reset run** restores the original ROM and all recorded inputs.

## Live mode

Select an edge and choose **Live mode**. The viewer replays the circuit through that edge with your current ROM and edits. It pauses with the state **after** the selected edge, even if you are inspecting the before phase. Future scripted input changes are left in the recording. The live clock starts with each input at its current level.

- Choose **Run** to continue at the selected rate. Choose **Pause** to stop. The clock also pauses when the browser tab is hidden.
- Click a one-bit input to switch it between 0 and 1. With keyboard focus on the switch, press **Space** or **Enter** to toggle it. For wider inputs, type a decimal, binary or hexadecimal value. Press **Enter** or leave the field to apply it. **Esc** cancels the edit.
- Hold a key to drive its matching one-bit board input high. Each available key appears on its button and in **?** help. You can hold several keys together, or hold a key and step with **→**.
- Releasing a key restores the button’s latched level. Clicking during a hold changes that level for the release. Opening a dialog, entering an edit field or leaving the window releases held keys. Modified keystrokes and typing in fields do not drive the circuit.
- Inputs hold until changed. Changes apply on the next simulated edge. While paused, use **→** at the latest edge to execute one step.
- Scrub the waveform to pause and review recent history. **Home** and **End** go to the oldest and newest retained edges. **Run** always resumes the latest state. The controls show the levels for the next step, while the signal list shows the inspected edge.
- **Back to recording** discards the live run and restores the original position, ROM and input edits.

Live mode retains up to 4,096 edges. Older waveform samples expire in batches. The viewer keeps the contents and last write of every RAM bank at the start of the retained window, so pixels and RAM values stay accurate. Live mode defaults to **Fast** for large raster displays, 8,192 Hz for framebuffers of at least 256 words and 512 Hz otherwise. The [animation sample](../../../samples/animation/) writes 256 bytes per frame, so 8,192 edges per second supplies 32 frames per second. At higher clock rates the browser advances several consecutive edges per screen update. The rate is a target, and slower devices can run below it.

### Keypad controls

The [Thumb board](../../../samples/thumb/) groups the ten keypad buttons together. Hover over a button to see the circuit input name. The same shortcuts work on other boards that declare any of these one-bit inputs at the top level.

| Control | Hold | Circuit input |
| --- | --- | --- |
| Left, right | **A**, **D** | `left`, `right` |
| Up, down | **W**, **S** | `up`, `down` |
| Button A, Button B | **X**, **Z** | `action`, `button_b` |
| Select, Start | **C**, **V** | `button_select`, `button_start` |
| Shoulder L, Shoulder R | **Q**, **E** | `shoulder_l`, `shoulder_r` |

### Fast clock

Choose **Fast** in the live clock menu to run without a fixed frequency. You can switch speeds during a run. The viewer advances the circuit in short bursts and checks for a breakpoint on every clock. It stops on the first match, even when that signal is high for only one clock. For example, try the [live GBA LCD board](../../../samples/gba_lcd/README.md#draw-the-test-card-live) and break on `lcd.frame` rising **Before edge** to advance one complete picture at a time.

The number of edges per redraw depends on the device and the circuit. Choose a fixed rate to watch a short sequence in detail. At **Fast**, a single redraw can cover more than the retained history, so set a breakpoint before running if you need to inspect a particular event. **Pause**, inputs, and **Save trace** take effect between bursts.

## Saving a recording

Choose **Save trace** or press **Ctrl+S** (**⌘S** on a Mac). The viewer pauses and downloads a file named for its inclusive edge range, such as `fabrica-1024-4607.ftrace`. The cursor position and selected phase do not limit the capture.

- In playback, save the whole recording, including changes from input edits and ROM replacements.
- In live mode, save the entire retained history, up to 4,096 edges. Save before choosing **Back to recording**. Once older edges drop out, the file includes the preceding sample, the contents of every RAM bank and, for a raster, the color image at the start of the window. You can still see pixels written much earlier.
- Use **Open trace** or drop the file onto a viewer to inspect it. Opening a file replaces the current session. Reopen the standalone HTML to return to an executable board.

The [Omega Wire recording](../../../wiki/design/trace.md#omega-wire-records) contains the circuit and both phases of every signal, including observed input levels and ROM reads. It omits the executable module, cartridge image, current breakpoint and viewer settings. Treat sampled data as part of what you share. Imported recordings support playback, inspection and breakpoint searches. They cannot resume execution.

## Embedding

The [CLI](../../../wiki/design/trace.md#share-a-recording-as-html) provides two export modes. Use `--playback` for a recording such as the [GBA LCD sample](../../../samples/gba_lcd/README.md). Use `--viewer` to include the circuit evaluator, drive log and cartridge for a run starting at power-on.

The template contains two `application/octet-stream` script elements. Replace `null` in `id="trace"` with the base64-encoded FTR1, FTR2 or FTR3 recording. The optional `id="engine"` element accepts an FEN1 companion generated by the compiler. Leave it as `null` for playback only. Each line is independently base64 encoded. The viewer decodes each nonempty line and concatenates the bytes before reading the [wire records](../../../wiki/design/trace.md).

The viewer accepts 1–10,000 consecutive edges and up to 4,096 signals of 1–32 bits each. RAM banks use 1–16 address bits, with up to 65,536 words per bank and 262,144 words across the circuit. The file picker and drop target accept local recordings up to 400 MiB.

Circuits with up to 256 signals use FAB1 or FAB2. FAB3 packs 10-bit indices for 257–1,024 signals. FAB4 stores each operand index in a little-endian 16-bit field for 1,025–4,096 signals. To locate a signal near the end of a large circuit, type its zero-based index in the filter, for example `#4095`.
