# Cartridge animation

[Home](../../README.md) · [Board](board.fab) · [Frame reader](../../library/video/frame_reader.fab) · [Cartridge generator](frames.omg) · [Viewer](../../source/distribution/viewer/README.md#live-mode)

This board copies a 64 KiB cartridge into a 64 × 32 monochrome display one byte per clock edge. The cartridge holds 256 drawings of a balloon drifting over the mountains. The [frame reader](../../library/video/frame_reader.fab) supplies the source and destination addresses. The viewer sees the same RAM writes as the logic analyzer.

![A balloon and crescent moon on the live display, with the frame reader signals below](display.png)

## Run the animation

Run `make demo` from the repository root and open **build/animation.html**. Choose **Display**, then **Live mode** and **Run**. At 8,192 edges per second the board transfers 32 frames per second. A complete pass takes eight seconds at that rate. The browser may show fewer updates on slower devices.

| Input | Effect |
| --- | --- |
| `scroll_x` | Shift the picture left by 0–63 pixels. Pixels leaving the left edge reappear on the right. |
| `scroll_y` | Shift the picture up by 0–31 rows. Rows leaving the top reappear at the bottom. |
| `pause` | Hold both addresses and stop writing. The simulation clock continues. |
| `reverse` | Sampled on the last write of each frame. Select the preceding frame, wrapping from 0 to 255. |
| `restart` | Clear both addresses and suppress writes, even while paused. Release it to resume from byte zero. RAM retains its contents until overwritten. |

The toolbar **Pause** button stops execution so you can inspect the waveforms. A frame takes 256 edges to replace. If you stop partway through a frame, you can see rows from two images. Click a pixel to inspect the stored byte and its address.

## Inspect a scrolling row

In live mode, enter `13` in **scroll_x** and press **Enter**. Set **scroll_y** to `7` the same way. Each write uses the current offsets, so allow 256 edges for a complete redraw. The top left pixel now comes from column 13, row 7 of the source frame.

The [scroll circuit](../../library/video/scroll.fab) splits the address into an eight-bit frame number, a five-bit row and a three-bit byte column. The horizontal offset of 13 moves the read by one whole byte and five more pixels. To inspect how it works, search for `view.pair` and open **Logic**. Two ROM ports read adjacent bytes in the same row. The circuit [joins the two bytes](../../wiki/design/artifact.md#split-and-join-a-bus), shifts the pair left by five bits and selects the top eight bits for the display. When the first byte is column 7, the second comes from column 0 of that row.

## Trace the cartridge boundary

The bundled recording covers four forward frames. Choose **Back to recording** and inspect edge 255, the last write of frame 0. Open **Inputs**, set `reverse` to 1 and choose **Run**. The reader now points to `0xFF00`. The next 256 transfers copy frame 255. At edge 511 the reader writes the final cartridge byte, at address `0xFFFF`, into display byte 255.

For a headless recording that crosses both ends of the address space, release `reverse` at edge 256.

```sh
build/omega-program trace samples/animation/board.fab \\
  --rom samples/animation/frames.rom --edges 520 \\
  --set 0 reverse 1 --set 256 reverse 0 \\
  --framebuffer screen 64 32 > build/wrap.ftrace
```

| Edges | Cartridge bytes | Display bytes |
| --- | --- | --- |
| 0–255 | `0x0000`–`0x00FF` | 0–255 |
| 256–511 | `0xFF00`–`0xFFFF` | 0–255 |
| 512–519 | `0x0000`–`0x0007` | 0–7 |

## Make a cartridge

Edit [frames.omg](frames.omg) and run `make cartridges`. Use **Load ROM** to open `build/frames.rom`. The generator writes all 256 frames in sequence. Each frame contains 32 rows of eight bytes. Bit 7 of the first byte is the top left pixel. The cartridge is raw hardware media with no header. The [recording and browser companion](../../wiki/design/trace.md#omega-wire-records) use Omega Wire CompactBinary.
