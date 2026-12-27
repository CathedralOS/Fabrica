# SystemVerilog export

[Home](../../README.md) · [Circuit operations and file formats](artifact.md) · [Clock edge rules](simulation.md#one-clock-edge) · [Cartridge sample](../../samples/cartridge_boot/)

Run `build/omega-program verilog FILE` to write a single SystemVerilog module to standard output. The [exporter](../../source/compiler/circuit-to-rtl/verilog.omg) accepts the same verified circuit as the simulator. Compiling a source file to FAB1, FAB2, FAB3 or FAB4 and exporting the saved file produces identical RTL.

## Port mapping

The top module is `fabrica`. Index `i` is the zero-based declaration index in the source, the circuit record number and the position in a trace's `nodes` array. The exporter keeps signal names in comments. Generated identifiers stay valid even for signals named `module`, `clk` or `input`.

| Port | Direction | Meaning |
| --- | --- | --- |
| `clk` | Input | The rising edge samples all registers and RAM ports. |
| `media` | Input | One cartridge shared by all ROM ports. Omitted on boards without a ROM. |
| `in_i` | Input | External value for an `input` node. Drive zero initially unless the test specifies another value. |
| `n_i` | Output | Current value of node `i`. Every signal is observable, including inputs, registers and RAM read outputs. |

Signal ports are unsigned packed vectors from `[width-1:0]` down to `[0:0]`. A ROM with a `w`-bit address needs exactly `2^w` bytes. Each read is combinational. All ports use the same address width and share the same cartridge. Supply stable media for the run.

| Address width | Cartridge size | SystemVerilog port and byte order |
| --- | --- | --- |
| 1–8 bits | 2–256 bytes | Packed vector. Byte zero occupies `media[7:0]`. Byte `a` is `media[8*a +: 8]`. |
| 9–16 bits | 512–65,536 bytes | Unpacked array of unsigned bytes in increasing address order. Byte `a` is `media[a]`. |

For example, the eight bytes in the cartridge boot sample give `64'h000380020001a500`. The [animation board](../../samples/animation/board.fab) uses `input wire [7:0] media [0:65535]`. For these larger images the [testbench generator](../../tests/rtl/compare.py) writes one hexadecimal byte per line into a temporary file, then loads the array with `$readmemh`. This keeps large literals out of the design and the testbench.

## Behavior

All 21 [operations](artifact.md#operations) use unsigned signals. A slice emits an indexed part-select `a[low +: width]`. Concatenation emits `{a, b}` with the high bits on the left. Sized literals and equal-width arithmetic preserve wrapping. A multiply assigns `a * b` to an equally wide signal, retaining the low product bits. Shifts are logical and retain the entire shift count, so shifting by the operand width or more produces zero. Feedback passes through registers or RAM.

A register starts at its declared literal and takes its next value with a nonblocking assignment at the rising edge. This requires a synthesis target that supports register power-up initialization. Reset, if present, is ordinary circuit logic. The wrapper supplies clock, input levels and cartridge data. The exported module includes no file access, delays, clock generator or display logic beyond what the circuit describes.

Each [RAM](artifact.md#synchronous-ram) becomes a separate unpacked array with a registered output. An initial loop clears every word. At the rising edge one nonblocking assignment samples the addressed word and another conditionally writes data. A simultaneous read and write to the same address produces the old value. Changing a read address between edges leaves the output unchanged. Check that the synthesis target supports memory initialization and preserves this read behavior.

To compare against a trace, drive all events for an edge while the clock is low and wait for combinational signals to settle. Record `before`, raise the clock, then wait for register updates and combinational settling before recording `after`. Use known binary inputs throughout. Fabrica models two-state signals.

## Run the cartridge test

These commands use Verilator 5 and the CLI built by `make`. Run them from the repository root.

```sh
mkdir -p build/rtl
build/omega-program verilog samples/cartridge_boot/board.fab > build/rtl/fabrica.sv
verilator --lint-only build/rtl/fabrica.sv
verilator --binary --timing -Wno-PINMISSING --top-module cartridge_boot_tb \
  --Mdir build/rtl/obj build/rtl/fabrica.sv tests/rtl/cartridge_boot_tb.sv
build/rtl/obj/Vcartridge_boot_tb
```

The [testbench](../../tests/rtl/cartridge_boot_tb.sv) reads the sample ROM and connects just the outputs it checks, hence `-Wno-PINMISSING`. It checks accepted writes at edges 3 and 12, CPU stalls, completed frames at edges 11 and 20, and panel blanking without changing the stored frame.

For a signal-by-signal comparison with the reference simulator, run the [comparison script](../../tests/rtl/compare.py) using Python 3.10 or later and Verilator.

```sh
python3 tests/rtl/compare.py build/omega-program
```

The script accepts a path to the CLI and an optional `--verilator` executable path. It generates a testbench in a temporary directory, drives the same events in both engines and checks every signal before and after each recorded edge. The [16 × 16 Game of Life board](../../samples/life/board.fab) exercises FAB3 signal indices across all sixteen rows over 96 edges, including pause and reset. The [two-port circuit](../../tests/rtl/two_ports.fab) reads opposite ends of a 64 KiB image while writing RAM. The animation test runs 520 edges, scrolling frames 0 and 255 across both row and byte boundaries before wrapping back to frame 0.

Both [GBA LCD boards](../../samples/gba_lcd/README.md) run for 282,128 clocks. Verilator advances from power-on without loading a snapshot. The test compares all 72 monochrome or 114 color signals against an FTR2 recording of edges 279664 through 282127. This covers the final hidden line and the next visible line without printing the entire run.

The [lockstep board](../../samples/lockstep/README.md) exercises FAB4. Both cores run from power-on through a stalled store, an injected disagreement and reset. The comparison starts at edge 4 and includes the history RAM output.

The [Thumb core](../../tests/thumb_unit.fab) starts with 160 edges with the memory bus held unready. The first 144 exercise the 16 register operations, including shifts at word and byte boundaries, carry and borrow. The next 16 cover nested calls, high registers, a write to PC and a fault on an ARM-state target. A separate 84-edge recording keeps the number of input changes below the CLI limit. Its first 22 edges exercise all four word addressing modes, including a changed instruction during a stall, a wrapped stack address, reset between halves and an unaligned store. The next 30 edges cover PC and SP address calculations, a three-register push and pop across address zero, stalls, a partial push at reset and invalid stack requests. Another 15 edges exercise `STMIA` and `LDMIA`, including a wait between registers, a base register in the transfer list and two register writes on the same clock. The final 17 check byte selection, sign extension, stalled stores and loads, and an unaligned signed halfword fault.

The [display status circuit](../../tests/gba_status.fab) compares lines around entry into VBlank with a simultaneous match on line 160 and an enable write. The [road cartridge](../../samples/thumb/road.md) compares both phases of edges 76376 through 78047 across a line match, the first HBlank request and a nine-clock stall on the acknowledgement.

The [timed DMA3 fixture](../../tests/gba_timed_dma3.fab) tests horizontal blanking, destination reload, dropped triggers and cancellation. The [waterfall cartridge](../../samples/thumb/waterfall.md) compares the first two horizontal blanking triggers and a complete 240-pixel transfer, including a stalled read.

The [DMA3 fixture](../../tests/gba_dma3.fab) transfers two words with stalls on a read and a write, then resets partway through a new transfer. The [train cartridge](../../samples/thumb/train.md) compares edges 240632 through 241167 across the last row of the first panorama. A six-clock stall delays the final write, processor release and interrupt.

The [keypad fixture](../../tests/gba_keypad.fab) programs KEYCNT one byte at a time and acknowledges IF while A+B remain held. The [keypad cartridge](../../samples/thumb/keypad.md) compares edges 244992 through 245127 with four buttons held and the IF store stalled for six clocks.

The [timer cartridge](../../samples/thumb/scope.md) runs through edge 247519. Starting at edge 247168, the comparison covers the first four-way overflow and a six-clock stall on the IF acknowledgement. Separate test circuits exercise the [timers](../../tests/gba_timers.fab) at the slowest divider and the [interrupt controller](../../tests/gba_irq.fab) with concurrent requests and byte writes.

The [Thumb board](../../samples/thumb/README.md) runs for 1,024 edges. A delayed data transfer, a stalled byte write, a reset during the draw loop and a keypad change exercise the core and its bus connections.

The [full-size RAM fixture](../../tests/rtl/large_ram.fab) writes different 32-bit values at address 65535 in four independent banks and wraps to zero. The trace starts at edge 1 with all 64 RAM snapshot blocks. The [color framebuffer](../../samples/framebuffer/README.md) runs through the end of its first 38,400-word fill. The testbench starts from power-on and compares both phases across the final write.

The [DMA board](../../samples/dma/README.md) runs for 7,000 edges. The test stalls a write, resets mid-transfer and starts a new copy from the night bank. It changes the bank input before the copy finishes and stalls the bus again while the LCD continues reading.

The [color mixer](../../samples/blend/board.fab) checks both palettes across a frame boundary as the controls switch from a gradual transition to two full-strength layers.

The [interrupt board](../../samples/interrupts/board.fab) runs for 1,024 edges through a raster split, two frame handlers, a suppressed raster request and reset during interrupt return.

The [tile board](../../samples/tiles/board.fab) runs through both map seams, a bank change and a mid-frame reset. The [map overview](../../samples/tiles/overview.fab) checks two tile readers and all 4,096 display words over 8,192 edges.

The [sprite board](../../samples/sprites/board.fab) runs for 1,536 edges through a pickup that overlaps on two consecutive scans. The [scrolling board](../../samples/scrolling/board.fab) runs for 1,040 edges through diagonal movement, a change of cartridge page and a mid-frame reset. The script follows the [handheld](../../samples/handheld/README.md) for 536 edges through the boot, button press and framebuffer inversion. It also tests two timer channels, the stopwatch and eight edges on the [two-bank RAM sample](../../samples/ram/board.fab) with address collisions, separate writes and disabled writes. It runs 30 cartridge edges and 10 edges of the [operator circuit](../../tests/rtl/operators.fab), including simultaneous register swaps, 32-bit literals, shift boundaries and ROM byte 255. A mismatch reports the circuit, sampling phase, edge, signal and both values.
