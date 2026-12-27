# Running and inspecting a circuit

[Home](../../README.md) · [Source and circuit files](artifact.md) · [Clock edge rules](simulation.md#one-clock-edge) · [Viewer](../../source/distribution/viewer/README.md)

The [CLI](../../source/distribution/cli/) reads a source file or a saved circuit. A successful `check` verifies the graph without loading media. A `trace` additionally binds media, queues input drives and runs a [session](../../source/platform/session/). Use a separate output path for each result. Shell redirection truncates the destination before the program starts.

```sh
build/omega-program trace samples/counter/counter.fab \
  --set 6 reset 1 --set 7 reset 0 --edges 16 > build/counter.ftrace
```

| Option | Meaning |
| --- | --- |
| `--edges COUNT` | Exclusive limit measured from edge zero, 1–4,294,967,295. Default 32. A file can contain up to 10,000 visible edges. |
| `--from EDGE` | Earliest edge to test or retain, default 0. A positive value saves a [segment](#save-a-segment) with RAM and the preceding edge. |
| `--until SIGNAL PHASE CONDITION` | Use the first [matching edge](#stop-at-a-signal) as the trigger. Without a match the run continues to the limit. |
| `--last N` | Keep the last N edges (1–10,000) ending at the trigger or the last simulated edge. Use raw output or `--playback`. See [long runs](#record-part-of-a-long-run). |
| `--after M` | Save up to M more edges after a match, within the original limit. Requires `--until` and `--last`. M must be positive and N + M must fit in 10,000. |
| `--rom PATH` | Required for ROM circuits. Supply exactly `2^w` bytes for a `w`-bit address (1–16 bits). All ROM ports read the same image. |
| `--set EDGE INPUT VALUE` | Drive before this edge. Decimal values must fit the named input. Up to 256 drives can be given in any order. The last one for the same input and edge wins. An undriven input starts at zero. |
| `--panel SIGNAL WIDTH HEIGHT` | Interpret the post-edge value as a monochrome bitmap. The dimensions must multiply to the signal width. The most significant bit is the upper left pixel. |
| `--framebuffer SIGNAL WIDTH HEIGHT` | Display two or more consecutive words of a RAM, starting at address zero. Each row must contain a whole number of words. |
| `--raster COLOR X Y ENABLE WIDTH HEIGHT` | Drive a [BGR555 display](#sampling-a-color-display) from four pre-edge signals. |
| `--viewer PATH` | Embed the recording and executable circuit in the [HTML template](../../source/distribution/viewer/index.html). This output contains the complete ROM. Share only media you intend to distribute. |
| `--playback PATH` | Embed the recording in the HTML template for offline inspection. Supports segments and long runs. Choose either `--playback` or `--viewer`. |

## Stop at a signal

Use one `--until SIGNAL PHASE CONDITION` to limit a recording. For example, capture the first contact on the [sprite board](../../samples/sprites/README.md).

```sh
build/omega-program trace samples/sprites/board.fab \
  --rom samples/sprites/program.rom --edges 1536 \
  --set 256 right 1 --set 768 right 0 --framebuffer screen 64 32 \
  --until collision before rise > build/collision.ftrace
```

The recording includes edges 0 through 890. Both sides of edge 890 and its RAM write are available. Use `--until hit after rise` instead to capture the completed frame at edge 1023, or `--until io.page after eq 2` for the CPU's page update at edge 1057.

Use the signal's full name, including any instance path. Choose `before` for the settled value after inputs have been driven and before the clock commits, or `after` for the settled value after that commit. Each comparison uses one phase throughout.

| Condition | First matching sample |
| --- | --- |
| `eq VALUE` | The signal equals the specified unsigned decimal value. It must fit the signal width. Edge zero can match. |
| `change` | The value differs from the previous edge in the same phase. |
| `rise` | A one-bit signal changed from 0 to 1. |
| `fall` | A one-bit signal changed from 1 to 0. |

A transition needs two samples. If nothing matches, the simulator runs to the requested limit. The default limit remains 32. All drives must be valid within the requested limit. An executable HTML export retains only the drives through the last recorded edge, in their original order.

The CLI first measures the length with the [session breakpoint evaluator](../../source/platform/session/breakpoint.omg), then replays the retained interval to write the exact header and sample count. A recording made with `--until` is byte-identical to a fixed-length capture of the same edges. It carries no saved condition or stop reason. Use the [viewer breakpoint controls](../../source/distribution/viewer/README.md#signal-breakpoints) to search or continue a live run.

## Trace a RAM value

The [viewer](../../source/distribution/viewer/README.md#inspecting-ram) can identify a write inside the recording. If the write has already fallen out of the window, replay from power-on with the same source or saved circuit, ROM and input changes. The `ram` command prints a single explanation without saving the intervening edges.

```sh
build/omega-program ram samples/handheld/board.fab screen 255 after \
  --rom samples/handheld/program.rom --set 232 button 1 --set 244 button 0
# screen[2] = 28, read at edge 255, written by cpu.a at edge 16

build/omega-program ram samples/handheld/board.fab screen 255 after --address 2 \
  --rom samples/handheld/program.rom --set 232 button 1 --set 244 button 0
# screen[2] = 227, written by cpu.a at edge 255
```

At edge 255 the processor inverts byte 2. The synchronous read returns 28 (`0x1C`) while the store replaces it with 227 (`0xE3`). The display uses the stored byte. Asking for `256 before` gives the same results as `255 after`.

Use `ram BOARD SIGNAL EDGE before|after` for the output of a RAM signal. Add `--address WORD` for a stored word in that bank. Edges and addresses are unsigned decimal numbers starting at zero. The maximum edge is 4,294,967,294. Supply up to 256 `--set EDGE INPUT VALUE` changes. Later changes can stay in the log when querying an earlier edge. This command needs the original inputs, including any live changes. A saved trace alone cannot establish the history before its snapshot.

Omega callers can use [the session query](../../source/platform/session/ram.omg) directly. Check `Origin.valid` before consuming the result. `read` indicates a sampled address and read edge. A stored query always uses the requested address. The output before the first edge has no read address. `written` distinguishes a real store from initial zero, even when edge zero wrote zero. `data_signal` identifies the write data input to inspect before `write_edge`. The query keeps one 32-bit write index per possible address in a single bank and runs in one forward pass.

## Save a segment

To see the first sprite collision through the frame update, save just edges 890–1023.

```sh
build/omega-program trace samples/sprites/board.fab \
  --rom samples/sprites/program.rom --edges 1536 \
  --set 256 right 1 --set 768 right 0 --framebuffer screen 64 32 \
  --from 890 --until hit after rise > build/collision-890-1023.ftrace
```

Open this file in the [viewer](../../source/distribution/viewer/README.md#saving-a-recording) and choose **Display**. The image already includes pixel writes from earlier frames. Search backward from the end for `collision` rising **Before edge** to find edges 898 and 890. The comparison at edge 890 uses a saved sample of edge 889.

`--edges` counts from zero, so `--from 890 --edges 1024` records the same 134 visible edges with these drives. The start must be less than the count. The simulator runs the skipped prefix once, applying drives at their original edge numbers. It starts checking `--until` at `--from`, even if `--last` later discards that edge. A positive start requires raw output or `--playback`. Executable exports need a full prefix to verify execution from reset.

## Record part of a long run

To inspect the end of a million-edge run, use `--edges 1000000 --last 8`. To see a specific interval, use absolute bounds such as `--from 999992 --edges 1000000`. Both commands save edges 999992–999999. Without `--last`, the requested interval must fit in 10,000 edges even when a breakpoint might shorten it.

When you know what to look for but don't know when it happens, keep some history on both sides of a trigger. This [interrupt board](../../samples/interrupts/README.md#inspect-a-scroll-wrap) pans right until the active offset reaches 255, then runs for another frame.

```sh
build/omega-program trace samples/interrupts/board.fab \
  --rom samples/interrupts/program.rom --framebuffer screen 64 32 \
  --edges 68000 --set 256 right 1 --until scan.active_x after eq 255 \
  --last 128 --after 256 > build/late_scroll.ftrace
```

Edge 65535 triggers the capture. The file includes 127 earlier edges, the match and 256 subsequent edges, for a total of 384. The first visible edge can never precede `--from`. If the condition never matches, the file contains only the final 128 edges. The simulator still evaluates every skipped edge, so a larger budget can cost more time even with a small file.

Open the raw file in any Fabrica viewer. The [recording](#omega-wire-records) includes the state needed for playback. To generate an executable HTML file with `--viewer`, omit `--last`, `--after` and any positive `--from`.

## Share a recording as HTML

Use `--playback` to give someone a single file they can open directly. For example, save the two lines on either side of the [GBA frame boundary](../../samples/gba_lcd/README.md).

```sh
build/omega-program trace samples/gba_lcd/board.fab \
  --rom samples/gba_lcd/chart.rom --set 0 invert 1 --framebuffer screen 240 160 \
  --edges 282128 --from 279664 \
  --playback source/distribution/viewer/index.html > build/gba_lcd.html
```

The viewer can inspect, search and save this recording. It has no executable circuit or separate ROM image. The file still contains the circuit definition, signal values including observed ROM reads, and any snapshot of RAM. Only share data you intend to disclose.

## Displaying RAM

Choose at most one of `--panel`, `--framebuffer` and `--raster`. On a RAM signal, `--panel` shows the registered read output. Use `--framebuffer` to see the contents of memory after each write, independently of the read address.

This example writes 165 and 60 to addresses 0 and 1 of the first [RAM bank](../../samples/ram/README.md). The first row reads `#.#..#.#..####..` after edge 1. The remaining seven rows are blank.

```sh
build/omega-program trace samples/ram/board.fab --edges 3 \
  --set 0 bus_enable 1 --set 0 bus_data 165 \
  --set 1 bus_write 1 --set 1 bus_data 60 --set 2 bus_enable 0 \
  --framebuffer memory_a 16 8 > build/ram.ftrace
```

For a RAM with `B` bits per word, the framebuffer width must be a positive multiple of `B` and the height must be positive. The number of displayed words is `(width / B) × height`, from 2 through the depth of that bank. Words occupy consecutive addresses in row-major order. The most significant bit of each word is its leftmost pixel. A set bit lights the pixel.

To reconstruct the image at edge `k`, start with zeroed words and apply writes from edge 0 through edge `k`, inclusive. Take write enable, write address and data from the RAM's fourth, second and third operands in each **before** sample. An enabled write to a displayed address replaces that word immediately for the selected image. Writes outside the displayed range leave the image unchanged. When a read and a write share an address, the panel can show the old read value while the framebuffer already contains the new word.

## Sampling a color display

The [color test card](../../samples/gba_lcd/README.md#inspect-a-color-pixel) sends one 15-bit BGR555 pixel at a time. To retain a completed picture and the first three lines of the following scan, run

```sh
build/omega-program trace samples/gba_lcd/color.fab \
  --rom samples/gba_lcd/chart.rom --from 280896 --edges 284592 \
  --raster color lcd.dot lcd.line sample 240 160 > build/color_frame.ftrace
```

Each display dimension must be 1–1,024 and the total area at most 65,536 pixels. The coordinate signals must be wide enough to address the last pixel in their respective dimensions. Coordinates start at zero at the upper left.

Every pixel starts black. Sample color, X, Y and the one-bit enable from the same **before** observation. A high enable updates the pixel at `Y × width + X` when both coordinates are in range. A low enable or an out-of-range position leaves the panel unchanged. The displayed image includes the selected edge, even when inspecting the before phase.

Red occupies bits 0–4, green bits 5–9 and blue bits 10–14. The viewer expands each five-bit channel `v` to eight bits with `(v << 3) | (v >> 2)`. The [session sampler](../../source/platform/session/raster.omg) collects the display while the circuit advances to the first visible edge. A fixed interval processes each skipped edge once. The snapshot can differ from video RAM if the processor has changed a pixel since the LCD last scanned it.

During a [trigger search](../../source/platform/session/window.omg), the simulator saves the image, circuit state and next input time together at the start of each block. Each block spans at least 256 edges and at least the requested history. Keeping the current and previous block starts is enough to recover the first visible edge even when the trigger falls on a block boundary. The simulator resumes from the nearest preceding block to reconstruct the exact window. These checkpoints exist only during the search.

## Omega Wire records

The [numbered schemas](../../source/platform/trace/record.omg) use Omega's [CompactBinary codec](https://github.com/CathedralOS/Omega/blob/main/source/library/core/wire/compact_binary.omg). The [CLI](../../source/distribution/cli/trace.omg) streams the header once, then one edge at a time. The viewer retains both phases for every signal. The CLI accepts up to 65,536 bytes per source file, 262,144 bytes per [project](components.md#current-limits) and 131,072 bytes of HTML template.

An observation file (`.ftrace`) starts with four ASCII bytes identifying one of three layouts. All contain a checked circuit and observations.

- `FTR1` carries a header followed by the declared number of edges. Complete runs start at edge zero. Older partial captures may start later with unknown initial RAM.
- `FTR2` carries a header, one preceding edge, the RAM snapshot blocks and then the declared number of visible edges. The preceding edge is always exactly one earlier than the first visible edge. It supplies both phases for transition checks and stays outside the visible count. A segment starting at edge 1 thus stores edge 0 as context.
- `FTR3` carries a header and raster descriptor followed by the declared edges. If the first edge is positive, insert the preceding edge, the RAM snapshot blocks and the display snapshots between the descriptor and the first visible edge. A raster starting at zero omits all this context.

The separately encoded `FEN1` companion holds the executable evaluator, original cartridge and timed drives for a trusted standalone HTML export.

Each record is one length-prefixed blob. Its body begins with era zero followed by every numbered field in ascending order. Each field starts with its field number. Scalars, lengths and field numbers use Omega Wire's canonical unsigned LEB128 encoding. A blob carries a byte count followed by that many bytes. A packed vector is a blob of consecutive encoded unsigned integers. The length counts **bytes**, including when a value needs several bytes. Readers must consume each frame exactly and reject trailing bytes, unknown eras, missing fields and malformed lengths.

| Record | Field | Encoding | Meaning |
| --- | ---: | --- | --- |
| Header | 0 | Blob | Exact [FAB1, FAB2, FAB3 or FAB4 artifact](artifact.md#binary-layout), including its magic |
| Header | 1 | Scalar | Visible edge count, 1–10,000 |
| Header | 2 | Scalar | Display signal index plus one, or zero for no display |
| Header | 3, 4 | Scalars | Display width and height in pixels, both zero when absent |
| Raster | 0, 1, 2 | Scalars | Zero-based signal indices for X, Y and enable. The header display signal is the color index plus one. |
| Raster | 3 | Scalar | First visible edge number |
| Edge | 0 | Scalar | Consecutive edge number, starting at zero for a complete run |
| Edge | 1 | Packed | Settled input and signal values before sampling |
| Edge | 2 | Packed | Settled values after the simultaneous state update |
| Snapshot | 0 | Packed | RAM words or a block of BGR555 pixels after the preceding edge |
| Engine | 0 | Blob | WebAssembly module |
| Engine | 1 | Blob | ROM bytes, up to 65,536, empty when absent |
| Engine | 2 | Packed | Ordered triples of edge, zero-based input index and value |

The RAM snapshot contains exactly the combined depth of all RAM banks, at most 262,144 words (64 full blocks). Concatenate the banks in declaration order, with addresses increasing within each bank. Write one Snapshot record per 4,096 words. Only the last block can be shorter. The circuit determines how many records to read, including one empty record if there is no RAM. For example, an eight-word bank followed by an 8,192-word bank occupies three records of 4,096, 4,096 and eight values. The first record holds all eight words from the first bank and addresses 0–4087 of the second. Older circuits with at most 4,096 words keep the same single-record encoding.

Each value fits its bank's word width. A bank written on the preceding edge contains that write at the sampled address, even when its registered output still shows the old word. Apply visible writes starting with the first visible edge. Each absolute edge number fits an unsigned 32-bit integer.

In an FTR3 segment, display snapshots cover exactly `width × height` pixels in row order. Each snapshot contains 4,096 values except the last, which contains the remaining 1–4,096. Each value must fit 15 bits. If the preceding edge sampled a visible pixel, that pixel must agree with the snapshot. A 240 × 160 display uses nine full records and a final record of 1,536 pixels.

In FTR1 and FTR2 the header dimensions identify the display mode without extra fields. When a display is present, an area equal to the signal width selects the single-word panel. A larger area selects a [RAM framebuffer](#displaying-ram) and must satisfy its layout rules. Smaller areas are invalid. FTR1 stores the write operands as ordinary signal samples, so no extra snapshots are needed.

Each phase contains one value per signal in declaration order. The viewer reconstructs [nested instances](components.md) from dotted paths. On flat boards it groups adjacent names with the same prefix before the first underscore. The circuit bytes remain the only source of signal definitions.

For example, an edge numbered 0 with one signal changing from 127 to 128 encodes as `0A 00 00 00 01 01 7F 02 02 80 01` in hexadecimal. The initial `0A` is the ten-byte body length. The final two bytes encode 128.

For HTML transport the CLI base64-encodes the magic and each complete framed record on separate lines. Decode each line independently and concatenate the bytes. This reconstructs exactly the same stream as a raw file. The viewer never executes bytes from an imported recording.

## Running the same circuit offline

`build/omega-program wasm FILE` emits an import-free WebAssembly module with fixed memory. The signal count and cartridge size determine the offsets. RAM depth determines how many pages the module needs. The [generator](../../source/compiler/circuit-to-wasm/wasm.omg) verifies the circuit and lowers its combinational schedule into straight-line instructions. Register and RAM updates sample the pre-edge values. Integer operations use 32-bit words, mask narrow outputs and explicitly handle oversized shifts. The browser needs WebAssembly bulk memory support.

These are byte offsets in exported `memory`. Each page contains 65,536 bytes. Round `RAM offset + 4 × total RAM words` up to a whole number of pages. The initial size and maximum size are equal.

| Signals | ROM bytes | Pages | Current values | Pre-edge values | ROM | RAM |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1–256 | 0–256 | 1–17 | 0 | 1024 | 2048 | 2304 |
| 1–256 | 512–65,536 | 2–18 | 0 | 1024 | 2048 | 67584 |
| 257–1,024 | 0–65,536 | 2–18 | 0 | 4096 | 8192 | 73728 |
| 1,025–4,096 | 0–65,536 | 2–18 | 0 | 16384 | 32768 | 98304 |

Current and pre-edge values are little-endian unsigned 32-bit words in declaration order. The pre-edge copy is valid after `step()` or `stepHeld()`. RAM banks are packed in declaration order with one little-endian 32-bit word per address. Only the first layout reserves a smaller ROM range. Resetting RAM leaves the ROM in place in every layout.

Each call to `init()` clears all RAM words and registered read outputs. Each `ram` node exposes its registered output in the trace. Its four operands are read address, write address, data and enable. A write uses the **before** values. The output after that edge is the old contents of the sampled read address. [The RAM example](../../samples/ram/README.md) shows how these observations differ.

A host copies the exact ROM into memory and calls `init()` to clear inputs, seed registers and settle. Before each call to `step()`, write only declared inputs with values fitting their widths. The host owns timing and input validation. To swap a ROM, replace the bytes, call `init()` and replay from edge zero.

When inputs and memory are unchanged since the last call to `init()`, `step()` or `stepHeld()`, a host may call `stepHeld()` to advance one edge. The current values are already settled. The module still copies every signal into the pre-edge region, commits all registers and RAM ports, and settles the new outputs. Calling `stepHeld()` after changing inputs can commit stale values. Use `step()` for a drive and as a fallback on modules without the optional export.

The standalone viewer embeds this module alongside the ROM and input schedule. It replays the original run and compares every value in both phases before enabling edits or [live mode](../../source/distribution/viewer/README.md#live-mode). Each recording edit reruns the same bounded interval. Live execution replays through the selected edge and checks that prefix against the current recording, including any edits. The host then steps the same WebAssembly instance with user-controlled input levels. Saving the retained history writes a separate file and leaves the embedded records unchanged. A raster uses FTR3 throughout a live run. Other live runs use FTR1 while they retain edge zero and FTR2 after the history rolls forward. Imported files stay in playback mode.
