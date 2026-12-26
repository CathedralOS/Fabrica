# Scrolling tile maps

[Home](../../README.md) · [Board](board.fab) · [Whole map](overview.fab) · [Cartridge](program.omg) · [Tiles](../common/village.omg) · [Video components](../../library/video/README.md#tile-maps)

Run `make demo` from the repository root and open **build/tiles.html**. Choose **Display**, **Live mode** and **Run**. Hold **WASD** to move the 64 × 32 window around a 256 × 256 village. Hold **X** for winter. Release it to return to summer. Both axes wrap, so moving up and left at the starting point crosses both seams.

![The tile board in live mode showing a cottage, trees, a bridge and the two tile ID probes.](display.png)

The board runs the same [Cpu8 program](../common/controller.omg) as the [scrolling sample](../scrolling/README.md). Each frame the CPU samples the buttons once, adjusts the coordinates by one pixel per pressed direction and selects a map. Opposite directions cancel. The [wide bus](../../library/bus/README.md#eight-bit-scroll-offsets) keeps all eight bits at addresses `F0` and `F1`. The scanner samples those offsets and the low six bits of `F2` on the last write of a frame. This keeps the map and position stable for the next 256 writes.

## Follow a byte from the cartridge to the display

Choose **Back to recording**. Press **B**, enter `scan.active_map`, choose **After edge** and **Changes**, then press **Set breakpoint** and **]**. At edge 767 the scanner finishes the summer image and selects map 2. Advance once and choose **Before edge**.

| Signal | Value at edge 768 | Meaning |
| --- | --- | --- |
| `scan.active_x`, `scan.active_y` | 2, 0 | The window starts two pixels into the top row. |
| `scan.view.left_address`, `scan.view.right_address` | `0800`, `0801` | First two cells of the winter map, in hexadecimal. |
| `scan.view.left_id`, `scan.view.right_id` | `59`, `5F` | The characters `Y` and `_` select a snowy tree and snow. |
| `scan.view.left_source`, `scan.view.right_source` | `12C8`, `12F8` | Addresses of the first row of each pattern. |
| `scan.view.left_row`, `scan.view.right_row` | `E7`, `FF` | The scanner joins the two rows and shifts left by two pixels. |
| `scan.pixels` | `9F` | The high byte after shifting goes to display word zero. |

Switch to **RAM** and choose `screen`. Word zero changes from `30` to `9F` on that edge. The registered read output still shows `30` after the simultaneous read and write. Edge 1023 completes the first winter image. The last recorded edge, 1791, shows summer at (3, 2).

## Inspect the entire map

Open **build/tiles_overview.html** and choose **Display**. The first complete image is summer at edge 4095. Press **End** for winter at edge 8191. Click any pixel to locate its word in RAM.

![The complete summer map showing the paths, bridges and houses beyond the initial window.](overview.png)

The [overview circuit](overview.fab) uses two copies of `TileMap256` and a 12-bit address counter. The upper eight bits choose the row and the low four choose a 16-pixel span. Each reader supplies one byte. The circuit writes them side by side into one 16-bit word and fills all 4,096 words in a scan. This board reads the cartridge directly, without a processor. It samples **action** on the last edge to choose the next map.

## Edit the village

The cartridge has 65,536 bytes. Addresses below are hexadecimal.

| Range | Contents |
| --- | --- |
| `0000–00FF` | Cpu8 instructions on page 0 |
| `0400–07FF` | Summer map, 32 × 32 one-byte tile IDs |
| `0800–0BFF` | Winter map, same dimensions |
| `1000–17FF` | Shared patterns, 256 slots of eight bytes each |

In [village.omg](../common/village.omg), `village` gives each row as 32 characters. Each character's ASCII code is its tile ID. For example, replace a dot with `T` to plant a tree. The `winter` function maps that tree to `Y`. To change all copies of a tile, edit its 16 hexadecimal digits in `pattern`. Each pair encodes one row from the top down, with bit 7 on the left.

Run `make cartridges` and use **Load ROM** in either viewer to open `build/tiles.rom`. The same image works in both boards. To change the cartridge used by `make demo`, copy the rebuilt image to `samples/tiles/program.rom` and rebuild the demos.
