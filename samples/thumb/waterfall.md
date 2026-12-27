# Waterfall

[Board](board.fab) · [Thumb program](waterfall.omg) · [Artwork](waterfall_art.omg) · [Cartridge](waterfall.rom) · [DMA3 registers](../../library/bus/README.md#gba-dma3)

Run `make demo` and open **build/waterfall.html**. Select **Live mode** and **Run**. The first scan stays black while the processor paints the background. Water then moves down one row per frame. Hold **X** for four rows per frame or **Z** to freeze the water. Z wins if you hold both. The clock and DMA keep running while the picture is frozen.

![The waterfall at the start of vertical blanking. The armed DMA channel takes the bus to repaint the spray.](waterfall.png)

## Two transfers on one channel

The processor arms DMA3 to copy 960 words of spray into rows 112–119 at the start of vertical blanking. It polls IF, acknowledges bit 11 after the last write and enables mode 3. It then sets up a repeating transfer of 240 halfwords per horizontal blank. The CPU samples the buttons after each group of 64 rows and selects the next source offset.

| LCD event | Bus operation |
| --- | --- |
| Line 47, clock 1005 | HBlank starts the first row. The controller reads a pixel on the next clock and writes it on the clock after that. |
| Line 48, clock 0 | Without stalls, 113 pixels have already been written. The copy continues at two clocks per pixel while the LCD scans at four clocks per pixel through a separate read port. |
| Lines 48–110, clock 1005 | Each HBlank starts another row. The source and destination advance across transfers. |
| Line 111 | The CPU resumes after the last write, clears enable and arms the next VBlank transfer. |
| Line 160 | VBlank starts the spray transfer. HBlank triggers stay disabled on all hidden lines, including line 227 where the VBlank flag has cleared. |

In **build/waterfall_frame.html**, inspect the signals before edge 478015. Both `dma.armed` and `dma.launch` are high. Step across that edge to see `dma.busy` rise. DMA reads two halfwords. The bus denies the first write for six clocks starting at edge 478018. The writes to `0600D200` and `0600D202` land on edges 478024 and 478025. The processor waits throughout the copy.

## Cartridge layout

Run `make cartridges` to regenerate **build/waterfall.rom**. These offsets are hexadecimal bytes from the cartridge base at `08000000`.

| Offset | Contents |
| --- | --- |
| 0000 | Thumb instructions and literal pool |
| 0200 | Run-length encoded backdrop with a blank band for the moving pixels |
| 2E00 | First 240 × 8 spray image |
| 3D00 | Second spray image, selected when bit 2 of the row offset is set |
| 4C00 | Three copies of a 240 × 32 strip of falling water |

The extra copies allow a single sequence of 64 consecutive rows to start at any offset from 0 to 31. Every sample comes from the cartridge. The viewer only receives the LCD output.

The board models a single channel with one grant per halfword and no cartridge wait states. The timing above describes this board. Long external stalls can let the LCD catch up with DMA.
