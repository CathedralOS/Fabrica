# Video components

[Home](../../README.md) · [Source format](../../wiki/design/artifact.md) · [Display registers](../bus/README.md)

## Game Boy Advance LCD timing

[GbaLcdTiming](gba_lcd.fab) takes a one-bit synchronous `reset` and an eight-bit `compare` line number. One edge represents one CPU clock. Use its outputs to drive your own pixel source or try the [240 × 160 test card](../../samples/gba_lcd/README.md).

| Outputs | Meaning before the edge |
| --- | --- |
| `clock`, `dot`, `line` | Clock 0–1231 within a line, dot 0–307 and line 0–227. Each dot lasts four clocks. |
| `visible`, `pixel` | Visible region and one pulse on the last clock of each visible dot. |
| `hblank`, `vblank`, `match` | Status flags for clocks 1006–1231, lines 160–226 and equality with `compare`. |
| `frame` | One pulse on the final clock of line 227. |
| `next_clock`, `next_line` | Counter values that will be loaded on this edge. |
| `hstart`, `height` | Timing constants 1006 and 160. |

Reset suppresses `visible`, `pixel` and `frame` immediately. It returns both counters to zero on the edge. The three status flags always follow the current counters.

## Color framebuffer

[Framebuffer240x160](framebuffer.fab) combines the scanner with a 65,536-word synchronous video RAM. Connect `reset`, a 16-bit word `address`, 15-bit BGR555 `data` and a one-bit `write` in that order. Reset restarts scanning and suppresses writes while preserving RAM. The [lake example](../../samples/framebuffer/README.md) uses the rising edge of `vblank` to begin each redraw.

Each visible dot reads address `240 × line + dot`. The read address remains stable for four clocks. The panel samples the registered `color` when `pixel` is high, one clock after the third read. A write on that third clock produces the old word for the current pixel. The component also exports `read`, `frame`, `hblank`, `vblank`, `dot`, `line` and `next_line`. Its one-bit outputs `hstart` and `vstart` pulse on entry into horizontal and vertical blanking. Only the first 38,400 words are visible. The write port can reach the entire bank.

## Display status and interrupt requests

[GbaDisplayStatus](gba_status.fab) exposes the LCD timing registers on a 16-bit bus. Connect the raw 32-bit byte address and assert `write` for each accepted store. The timing pins below come from a [Framebuffer240x160](framebuffer.fab) instance named `screen`.

```text
use ../../library/video/gba_status.fab as video
instance lcd video.GbaDisplayStatus reset address byte data write screen.line screen.next_line screen.hblank screen.vblank screen.hstart screen.vstart
```

`mapped` is high from `0x04000004` through `0x04000007`. The 16-bit `value` returns the aligned halfword even at an odd address. Unmapped reads return zero. A byte store uses the low eight bits of `data` and updates the lane selected by address bit 0.

| Address | Register | Read and write behavior |
| --- | --- | --- |
| `0x04000004` | DISPSTAT | `status` exposes the three live flags in bits 0–2, interrupt enables in bits 3–5 and the eight-bit `compare` target in bits 8–15. Only bits in `0xFF38` are writable. |
| `0x04000006` | VCOUNT | The current line number, zero-extended to 16 bits. Writes have no effect. |

The three bits of `requests` pulse before the edge that changes the corresponding flag. An interrupt controller can latch each event on that edge.

| Flag and request bit | Enable bit | Event |
| ---: | ---: | --- |
| 0 | 3 | `vstart` enters VBlank on line 160. |
| 1 | 4 | `hstart` enters HBlank at clock 1006 of each line. |
| 2 | 5 | A mismatch becomes a match between the line number and the compare target. |

The comparison uses both the upcoming line and any accepted target write. Writing the current line number midway through a line can therefore request an interrupt. All three events use the enables held before the edge. Enabling an interrupt while its flag is already high causes no request. Synchronous reset suppresses requests and clears the writable bits. Live flags continue to reflect the timing inputs.

The [road cartridge](../../samples/thumb/road.md) uses all three requests to draw while scanning.

## Alpha blending

[GbaAlphaBlend](blend.fab) takes two 15-bit BGR555 pixels and a 16-bit `alpha` value in GBA `BLDALPHA` format. Bits 0–4 select the first coefficient and bits 8–12 select the second. The other bits are ignored. Outputs `eva` and `evb` expose the coefficients clamped independently to 16.

Each channel computes `min(31, (first × eva + second × evb) >> 4)`. Both products and the sum use ten bits. The output `color` packs red in bits 0–4, green in bits 5–9 and blue in bits 10–14. All three channels are combinational. The caller selects the two layers and supplies the sampling clock.

```text
use ../../library/video/blend.fab as video
day 15 input
dusk 15 input
half 16 const 2056
instance mix video.GbaAlphaBlend day dusk half
color 15 buf mix.color
```

The [lake example](../../samples/blend/README.md) changes the weights every two dots and latches the controls once per LCD frame.

## Color output

[ColorRamp](color_ramp.fab) maps an eight-bit position to a 15-bit BGR555 `color`. Its red, green and blue channels use the same four-part waveform with offsets of 0, −85 and +85. Each channel stays at 31 for 64 positions, falls to zero over 64, stays at zero for 64 and rises to 31 over the final 64. The cycle wraps at 256.

The [color board](../../samples/gba_lcd/color.fab) adds a frame offset to the horizontal dot position. It routes the resulting color, both coordinates and a sampling pulse to a [raster display](../../wiki/design/trace.md#sampling-a-color-display).

[Bgr233](bgr233.fab) converts a byte to BGR555. Bits 2–0 are red, bits 5–3 are green and bits 7–6 are blue. A three-bit channel `abc` expands to `abcab` and a two-bit channel `ab` expands to `ababa`. The [DMA board](../../samples/dma/README.md) feeds the converter from a synchronous video RAM read.

## Monochrome screens

The following components work with a 64 × 32 monochrome screen. Each scan writes 256 bytes in row order. In each byte bit 7 is the leftmost pixel. The destination address is `8 × row + byte_column`.

## Background and timing

| Component | Inputs in order | Outputs |
| --- | --- | --- |
| [FrameReader](frame_reader.fab) | `pause reverse restart` | Cartridge `address`, display `destination`, `write` and `boundary` |
| [Scroll64x32](scroll.fab) | `address scroll_x scroll_y` | Eight adjacent `pixels` read from ROM with wrapping on both axes |
| [Scan64x32](scan.fab) | `reset page scroll_x scroll_y` | `active_page`, `destination`, `pixels`, `write` and `boundary` |

[FrameReader](../../samples/animation/board.fab) advances automatically through 256 cartridge pages. [Scan64x32](../../samples/scrolling/board.fab) selects one page from an external register. Its active page starts at 1. It samples the next page and both scroll offsets together as the last byte is written. `boundary` is high on that edge. Reset returns to page 1, clears both offsets and suppresses writes.

## Tile maps

[TileMap256 and TileScan64x32](tiles.fab) share a 64 KiB cartridge. A 1 KiB map contains 32 × 32 tile IDs in row order. A 2 KiB pattern bank holds 256 monochrome 8 × 8 tiles. The [tile example](../../samples/tiles/README.md) shows how two maps can select different patterns from one bank.

| Component | Inputs in order | Outputs |
| --- | --- | --- |
| `TileMap256` | `destination` (8), `scroll_x` (8), `scroll_y` (8), `map_bank` (6), `tile_bank` (5) | `pixels` (8) |
| `TileScan64x32` | `reset` (1), `map_bank` (6), `tile_bank` (5), `scroll_x` (8), `scroll_y` (8) | `destination`, `pixels`, `write`, `boundary`, `active_map`, `active_tiles`, `active_x`, `active_y` |

The combinational reader adds the scroll offsets to the viewport pixel coordinates. Both wrap independently at 256. For a world pixel at (x, y), the map byte is at `1024 × map_bank + 32 × floor(y / 8) + floor(x / 8)`. Its value selects a tile. Read the row at `2048 × tile_bank + 8 × id + (y mod 8)`. Bit 7 is the leftmost pixel.

The reader performs two map lookups and two pattern lookups to span a tile boundary. It joins the two rows, shifts left by the low three bits of the horizontal offset and takes the high byte. At column 31 the next column is zero on the same row. These are asynchronous ROM ports. A physical implementation with fewer ports would need to schedule the reads over multiple cycles.

The scanner writes one byte per edge and samples all four controls together on the write to address 255. Initial state and synchronous reset select map 1, pattern bank 2 and zero offsets. Reset suppresses writes and the boundary pulse, then restarts at address zero. The [overview board](../../samples/tiles/overview.fab) pairs two readers to draw a larger display.

## Display hexadecimal coordinates

[Coordinates](coordinates.fab) draws one byte of an eight-character strip. Connect the eight-bit destination, eight-bit X and Y values, and five-bit font bank in that order. The low three destination bits select the column. Bits 5–3 select a row within the glyph. The outputs are the ASCII `character` and the corresponding byte of `pixels` from the cartridge.

For example, X = 10 and Y = 255 give `X:0AY:FF`. The font uses the same eight-byte layout as a tile bank. An external multiplexer chooses when the strip appears. The [interrupt board](../../samples/interrupts/README.md) makes that choice with a CPU store.

## Position an 8 × 8 sprite

[Sprite8x8](sprite.fab) reads one row of a sprite and aligns it with the current destination byte. Connect the inputs in declaration order.

| Input | Width | Meaning |
| --- | ---: | --- |
| `destination` | 8 | Current byte address from the scanner |
| `x`, `y` | 6, 5 | Top left corner in screen pixels |
| `enable` | 1 | Low hides the sprite |
| `shape`, `ink` | 8 each | Opacity and color of the source row, bit 7 first |

The three-bit `row` output is the low three bits of the difference between the scan row and `y`. It depends only on the address and the vertical position. You can feed it back through combinational ROM reads to get `shape` and `ink` without creating a logic cycle. The [sprite board](../../samples/sprites/board.fab) uses separate eight-byte tables for the two planes.

| Shape bit | Ink bit | Result |
| --- | --- | --- |
| 0 | Either | Transparent |
| 1 | 0 | Opaque black |
| 1 | 1 | Opaque lit pixel |

The outputs `mask` and `pixels` cover only the current byte. Both are zero when hidden or outside the sprite. A sprite at x = 61 spans three pixels at the right edge and five at the left. The same wrap applies vertically.

## Combine two layers

[SpritePair](sprite.fab) takes `background mask_a pixels_a mask_b pixels_b front_a`. All inputs are bytes except the one-bit priority selector. `front_a` high gives A priority over B. Uncovered pixels retain their background color. `pixels` is the final byte for display RAM.

The one-bit `collision` output is high if both masks cover at least one common pixel in that byte. Opaque black pixels count. Priority and ink never affect collision.

[FrameCollision](collision.fab) takes `reset write boundary collision accept`. It remembers overlap on any enabled write. On `boundary` it includes that edge's write, publishes the result as `hit` and clears the accumulator. A low `accept` on the boundary publishes zero, useful when software has already replaced one of the objects. The result holds until the next boundary. Synchronous reset clears both the result and the accumulator.
