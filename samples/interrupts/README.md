# Raster and frame interrupts

[Home](../../README.md) · [Board](board.fab) · [Cartridge](program.omg) · [Cpu8Irq](../../library/processors/README.md#optional-interrupts) · [Interrupts2](../../library/bus/interrupts.fab)

Run `make demo`, open **build/interrupts.html** and choose **Display**. The [tile scanner](../../library/video/tiles.fab) draws the village. A CPU interrupt switches the pixel source to the [coordinate display](../../library/video/coordinates.fab) for the bottom eight rows. A second interrupt updates the view once per frame.

Choose **Live mode** and **Run**. Hold **WASD** to pan and **X** for winter. The strip displays the current horizontal and vertical offsets in hexadecimal. Move left from zero and X wraps to `FF`. Toggle **hide** to suppress the next raster request. The map then fills the screen. Toggle it again to bring back the strip.

![The CPU accepting a raster interrupt with the display at X 03 and Y 02. The waveform shows the jump, store, return and sleep.](display.png)

## Follow an interrupt

Choose **Back to recording** and press **Home**. Press **B** and set a breakpoint on `cpu.accept` **Before edge**, **Equals** `1`. Press **]** to reach edge 188. Look at `irq.vector` before the edge, then switch to **After edge** to see the jump in `cpu.pc`. Press **]** again to reach the frame interrupt at edge 256.

| Edge | What happens |
| ---: | --- |
| 0–1 | The foreground executes `EI` and `WAIT`. The CPU sleeps with its PC at `04`. The scanner keeps writing display RAM. |
| 187 | The byte counter matches `trigger`. Source 0 latches the raster request unless **hide** is high. |
| 188 | The CPU accepts vector `70`, saves its registers and wakes. `irq.ack0` clears the controller's first pending flag. |
| 189–191 | `LDX F5`, `LDI 01` and `STORE` set `strip`. Byte 191 still uses the map. |
| 192–194 | The first character row reaches the screen. `RETI` restores A, X and PC in that order. |
| 195–196 | The foreground jumps back to `WAIT` and sleeps again. |
| 255 | The scanner writes the last coordinate byte, clears the strip selection and latches the next map and offsets. Source 1 latches a frame request. |
| 256 | The CPU accepts vector `80`. The controller clears its second pending flag. |
| 259–264 | Software acknowledges the display's separate frame flag at `F4`, reads the buttons at `F3` and stores the snapshot at RAM address zero. |
| 277 | The recorded right press moves the horizontal register to 1. The scanner samples it at edge 511. |

Clock edges are decimal. Instruction bytes, vectors, port addresses and displayed coordinates are hexadecimal.

## Inspect a scroll wrap

Drop **build/late_scroll.ftrace** from `make demo` into the viewer. This [short recording of a long run](../../wiki/design/trace.md#record-part-of-a-long-run) opens at edge 65408 with half a frame already in display RAM. The cartridge has been moving right since the first frame interrupt.

Press **B** and set `scan.active_x` **After edge**, **Equals** `255`. Press **]** to reach edge 65535. The scanner just latched `FF` for the next frame. Choose **Display** to see the completed frame at `FE`. Press **End** to reach edge 65791. The strip now reads `X:FF` and the scanner has wrapped to zero. The difference comes from sampling the next offset on the same edge that writes the last byte of the current frame.

## Change the timing

The board has no row comparison in the pixel multiplexer. A store to the write-only port `F5` copies bit zero of A to `strip`. A high bit selects the text output. Reset or the final write of a frame clears it. The handler therefore determines the exact split. If you insert one `NOP` between `LDI` and `STORE` in [program.omg](program.omg) and move the following instructions two bytes later, the first text byte is written at address 193. The [timing test](../../tests/interrupts.mjs) tries that change and also removes the store entirely.

The processor saves one context. If a second source fires during a handler, its pending bit remains set until the CPU returns and accepts it. Repeated requests for the same source share one flag. A long handler can miss a display deadline even when the request is remembered.

## Cartridge layout

Page zero contains the foreground and both handlers. The frame handler jumps to the same [input and movement code](../common/controller.omg) as the [polling cartridge](../tiles/README.md) at byte 6. Both sample the buttons on the same edge. The maps and tile patterns come from [village.omg](../common/village.omg). The [font](font.omg) occupies the 2 KiB bank at `1800`. The status circuit reads one row at `1800 + 8 × character + row` using ASCII character codes.

Run `make cartridges` and use **Load ROM** in recording mode to try a rebuilt **build/interrupts.rom**.
