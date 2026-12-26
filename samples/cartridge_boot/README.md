# Boot from a cartridge and draw to an LCD

[Home](../../README.md) · [Clock edge rules](../../wiki/design/simulation.md#one-clock-edge) · [Workbench](../../wiki/design/workbench.md)

This sample tests the path from a cartridge read to a displayed pixel. It uses a four-instruction loop and a 4 × 2 monochrome panel so the entire trace can be checked by hand. Run `make demo` in the repository root, then open `build/cartridge_boot.html`. The [board](board.fab) and [cartridge](program.rom) are separate inputs.

![The cartridge, CPU, display controller and 4 × 2 LCD at edge 11](board.png)

For a headless run, use the same options without the viewer template.

```sh
build/omega-program trace samples/cartridge_boot/board.fab \
  --edges 30 --rom samples/cartridge_boot/program.rom \
  --set 0 controls_reset 1 --set 1 controls_reset 0 \
  --set 0 controls_enable 1 --set 6 controls_button 1 \
  --panel lcd_pixels 4 2 > build/cartridge_boot.ftrace
```

## Hardware

```mermaid
flowchart LR
    CPU -->|address| ROM[Cartridge ROM]
    ROM -->|instruction| CPU
    B[Button] --> CPU
    CPU -->|write request and data| D[Display controller]
    D -->|ready| CPU
    D -->|valid and pixel bit| LCD
    E[Panel enable] --> LCD
```

All devices share one rising-edge clock. Reset is active at edge 0 and inactive afterward. Reset clears the program counter, accumulator, controller, pixel position and panel. The button starts low and panel enable starts high.

The processor fetches one instruction from a combinational cartridge ROM per edge. It has a program counter and an 8-bit accumulator. A write to address `0x80` reaches the display controller. The controller asserts ready while idle. On a stalled write the processor holds the address, data and instruction until the controller accepts it.

## Cartridge contents

Each instruction occupies two bytes, opcode first. The 3-bit program counter selects a byte address. The second read port selects the following byte. All jumps in this circuit go to zero.

| Byte address | Bytes (hex) | Action |
| --- | --- | --- |
| 0 | `00 A5` | Load the operand into the accumulator. |
| 2 | `01 00` | If the button is high, invert all eight accumulator bits. |
| 4 | `02 80` | Write the accumulator to display port `0x80`. Advance only when ready. |
| 6 | `03 00` | Jump to byte address 0. |

Try a different image with **Load ROM**. The following command makes a cartridge that shows a lit top row followed by a lit bottom row.

```sh
printf '\000\360\001\000\002\200\003\000' > build/rows.rom
```

After accepting a write, the controller presents one valid bit on each of the next eight edges, most significant bit first. The panel samples a bit on each valid edge, left to right across the top row and then the bottom row. The eighth bit completes the frame. A low panel enable forces the displayed output to black and leaves the controller running.

## Expected trace

Queue the button rising before sampling edge 6. Keep it high for the rest of the run.

| Edge | CPU at sampling | Panel at sampling |
| --- | --- | --- |
| 0 | Reset | Cleared |
| 1 | Load `0xA5` | Idle |
| 2 | Button low, keep `0xA5` | Idle |
| 3 | Write `0xA5` accepted | Idle |
| 4 | Jump | First bit of frame 1 |
| 5 | Load `0xA5` | Second bit |
| 6 | Button high, produce `0x5A` | Third bit |
| 7–11 | Hold write of `0x5A` while busy | Remaining five bits, frame 1 complete at 11 |
| 12 | Write `0x5A` accepted | Idle |
| 13–20 | Repeat loop, next write stalls | Frame 2 complete at 20 |

With `#` for a lit pixel and `.` for an unlit pixel, the completed frames are

```text
edge 11    edge 20
#.#.       .#.#
.#.#       #.#.
```

The controller is still busy when edge 11 is sampled. Its final bit and the next CPU write cannot both be accepted at that edge. A write accepted one edge early exposes a state update order bug even when both images look correct.

## Acceptance checks

The [CLI tests](../../tests/cli.mjs) and [browser checks](../../tests/viewer.cjs) cover the runnable sample. These broader checks also describe planned desktop and schematic workflows.

- Compare the exact transaction and pixel traces in a headless run and a live desktop run. Repainting while paused must leave the edge counter unchanged.
- Move the panel and expand the CPU in the schematic. Circuit identity and both frames must stay the same.
- Tie panel enable low and rebuild. The panel must stay blank with the same CPU and controller trace.
- Save the checked circuit, remove the source project from the test environment and boot with the declared cartridge. Repeat with the same bytes supplied from memory and from a file.
- Save after edge 5, restore and replay the button change. Frame 2 must match. In a separate run without the button change, both frames must show `0xA5`.
- When compiled execution is available, compare both evaluators at every sampled edge. Report the first differing signal and phase.
