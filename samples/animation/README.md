# Cartridge animation

[Home](../../README.md) · [Board](board.fab) · [Frame reader](../../library/video/frame_reader.fab) · [Cartridge generator](frames.omg) · [Viewer](../../source/distribution/viewer/README.md#live-mode)

This board copies a 64 KiB cartridge into a 64 × 32 monochrome display one byte per clock edge. The cartridge holds 256 drawings of a balloon drifting over the mountains. The [frame reader](../../library/video/frame_reader.fab) supplies the source and destination addresses. The viewer sees the same RAM writes as the logic analyzer.

![A balloon and crescent moon on the live display, with the frame reader signals below](display.png)

## Run the animation

Run `make demo` from the repository root and open **build/animation.html**. Choose **Display**, then **Live mode** and **Run**. At 8,192 edges per second the board transfers 32 frames per second. A complete pass takes eight seconds at that rate. The browser may show fewer updates on slower devices.

| Input | Effect |
| --- | --- |
| `pause` | Hold both addresses and stop writing. The simulation clock continues. |
| `reverse` | Sampled on the last write of each frame. Select the preceding frame, wrapping from 0 to 255. |
| `restart` | Clear both addresses and suppress writes, even while paused. Release it to resume from byte zero. RAM retains its contents until overwritten. |

The toolbar **Pause** button stops execution so you can inspect the waveforms. A frame takes 256 edges to replace. If you stop partway through a frame, you can see rows from two images. Click a pixel to inspect the stored byte and its address.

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
