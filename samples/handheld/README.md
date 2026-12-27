# Programmable handheld

[Home](../../README.md) · [Board](board.fab) · [Cpu8 instructions](../../library/processors/README.md) · [Cartridge source](cartridge.omg) · [RAM framebuffers](../../wiki/design/trace.md)

A 256-byte cartridge contains a program and a picture. The processor copies the picture into the first 32 bytes of RAM, then waits for a button press. Pressing the button makes it read, invert and rewrite each byte. The viewer reconstructs the 16 × 16 display from the writes. The CPU and cartridge have no knowledge of the viewer.

![Cpu8 draws a heart in display RAM. The timeline shows the upcoming button press.](board.png)

## Watch the program run

From the repository root, run `make demo` and open **build/handheld.html**. The viewer opens on the first complete picture. Choose **64 Hz**, press **Home**, then **Space** to watch the board start from zeroed memory.

| Edge | What to look for |
| ---: | --- |
| 2 | The first store writes zero to byte 0. |
| 16 | Byte 2 lights the first three pixels in the second row. Click one of them to inspect that byte in RAM. |
| 219 | The last byte of the heart reaches the display. |
| 232 | The button goes high. The processor branches to byte address 20. |
| 237 | The first inverted byte reaches RAM. The button goes low at edge 244. |
| 252–255 | A two-edge load, an XOR and a store turn byte 2 from `0x1C` into `0xE3`. |
| 516 | The last inverted byte reaches RAM. The program waits for another press. |

To suppress the press, click edge 232 in the waveform, open **Inputs**, set `button` to 0 and choose **Run**. Press **End**. The heart keeps its original colors. **Reset run** restores the recording. Try **Load ROM** with [rocket.rom](rocket.rom) to replace the picture.

The display shows committed storage after the selected edge. The `screen` signal is the synchronous RAM **read port**. At edge 255 the store changes the pixels immediately while the read port still shows the previous byte.

To follow a pixel to its source, click the fourth pixel in the second row of the initial heart. RAM selects byte `0x02`. Choose **Go to write at edge 16** to inspect `cpu.a` just before the store. The accumulator holds `0x1C`. At edge 255, selecting that same word points to the new store, while **Data out** still points back to edge 16. The [viewer API](../../source/distribution/viewer/README.md#inspecting-ram) can query both values directly.

## Run the button scenario

Run `make handheld-scenario` with Node.js installed and open **build/handheld-scenario.html**. Choose **Play** to invert the heart. Use **Home** to watch from power-on. The viewer starts on the first complete image and plays at 64 edges per second.

This recording uses the [Omega button script](scenario/button.omg). The script observes the CPU just before each edge. It checks the program counter, opcode and branch destination against the [cartridge layout](addresses.omg).

| Next edge | Observation | Request |
| ---: | --- | --- |
| 224 | The firmware polls for a press at address 16. | Press the button. |
| 513 | The inversion is complete and address 38 polls for release. | Release the button. |
| 515 | The firmware has returned to address 16. | Finish before taking another step. |

The recorded edges are 0 through 514. The [host](scenario/control.omg) checks the request order and owns the button latch. The browser runs the script and the circuit as separate WebAssembly modules when it opens the page. **Button scenario** appears after the input changes and every signal before and after each edge agree with the original recording. Input edits and live mode then use the regular viewer controls. **Save trace** exports the recording without executable code. The same bytes are in **build/handheld-scenario.ftrace**.

Run `make test-handheld-scenario` to check the generated Omega circuit with the same provider in native code, interpreted source and saved Psi. The [verifier](scenario/verify.omg) checks the expected edges and all 32 picture bytes. The [Wasm tests](../../tests/handheld-scenario.mjs) take a one-instruction detour through spare cartridge space. This moves both button transitions one edge later. They also check the rocket, a blank cartridge and a provider that requests release first.

Use `make handheld-component` to [export the button script](scenario/component_build.omg) without the verifier, cartridge or board. [Inspect the export](../../wiki/design/scripting.md#export-the-scripts) in `build/handheld-scenario/component.psi`. The playable example still selects the script when it builds.

## Control the board

At edge 219 choose **Live mode**, then **Run**. The CPU waits in its polling loop until you toggle **button**. At 512 Hz the inversion takes a little over half a second. Leave the input high to see the CPU wait for release at byte address 38. Toggle it low and high again to restore the picture.

To watch a restart, set **reset** high. The CPU returns to address 0 and the display retains its pixels. Set **reset** low to redraw the original image from ROM. Pause and use the arrow keys to inspect each clock edge. **Back to recording** returns to the point where you entered [live mode](../../source/distribution/viewer/README.md#live-mode).

## Draw another cartridge

Copy [heart.txt](heart.txt) or [rocket.txt](rocket.txt) and edit the 16 rows of 16 pixels. Use `#` for a lit pixel and `.` for a dark one. The [Omega program](cartridge.omg) reads a drawing on standard input and writes a complete ROM to standard output.

```sh
make cartridges
cp samples/handheld/heart.txt build/drawing.txt
# Edit build/drawing.txt, then run the following command.
build/cartridges/omega-program < build/drawing.txt > build/drawing.rom
```

Load `build/drawing.rom` in the viewer. The cartridge contains 21 two-byte instructions, then 32 picture bytes starting at byte 42, then zero padding. Each row is two bytes with the leftmost pixel in bit 7 of the first byte. To change the program, edit the calls to `emit` in [cartridge.omg](cartridge.omg) and run `make cartridges` again. This produces `build/heart.rom` and `build/rocket.rom` and leaves the checked-in cartridges untouched.

## Record the board

```sh
build/omega-program trace samples/handheld/board.fab \\
  --rom samples/handheld/program.rom --edges 536 \\
  --set 232 button 1 --set 244 button 0 \\
  --framebuffer screen 16 16 > build/handheld.ftrace
```

The [board](board.fab) connects three asynchronous cartridge ports to the [Cpu8 component](../../library/processors/cpu8.fab). Instruction fetch, operand fetch and indexed data lookup can happen on the same edge. The RAM holds 256 bytes. Addresses 32 through 255 are available as working memory. A processor reset preserves RAM and restarts the copy loop. The display has no scan timing or separate refresh clock.
