# Sharing a bus between DMA and an LCD

[Home](../../README.md) · [Board](board.fab) · [DMA controller and arbiter](../../library/bus/README.md#byte-transfers-and-arbitration) · [Cartridge generator](scene.omg)

The [LCD](../../library/video/gba_lcd.fab) reads video RAM while a direct memory access (DMA) controller copies a lighthouse scene into it. Both devices need the same address bus. A late DMA write changes the picture, but the LCD must still put out one pixel every four clocks.

![Day scene on the LCD at the start of the night transfer.](display.png)

## Run the board

Run `make demo` and open **build/dma.html**. Choose **Live mode** and **Run**. The recorded start covers one line. The live circuit continues drawing the rest of the scene.

- Toggle **night** to choose the second scene. The DMA controller samples the switch once when it starts a copy. Switching back during the copy leaves that transfer unchanged.
- Toggle **stall** to deny DMA access to the bus. The LCD keeps reading the existing picture. Try stalling, changing **night**, waiting for a frame and releasing the stall. A line already drawn will keep its old colors until the next scan.
- Assert **reset** to cancel a transfer and return the scanner to the origin. Release it to start a fresh copy. Reset leaves the contents of video RAM intact.

To inspect a change without waiting for live simulation, open **build/dma_frame.html**. The display starts with the entire day scene. Press **End** to see the first line of the night scene, then select a pixel in that line to inspect its color on the sampling edge. The recording includes the previous picture and video RAM in its [Omega Wire snapshot](../../wiki/design/trace.md#sampling-a-color-display).

## Follow a stalled write

Use **build/dma.html** in recording mode. Select **Before edge** and follow the first eight bus cycles. Edge 0 starts the controller with the day bank selected. The first line starts at edge 1.

| Edge | Owner | Bus action |
| ---: | --- | --- |
| 1 | DMA | Read cartridge byte 0. |
| 2 | DMA | Write the returned byte to `8000`. |
| 3 | LCD | Read `8000` for the first dot. The DMA read of byte 1 waits. |
| 4 | DMA | Read byte 1. The LCD samples the result of its previous read. |
| 5 | DMA | Write byte 1 to `8001`. |
| 6 | DMA | Read byte 2. |
| 7 | LCD | Read `8000` again. The DMA controller saves byte 2 because its write has to wait. |
| 8 | DMA | Write the saved byte to `8002` while the LCD samples its second dot. |

At edge 7, `dma.write` is high but `arb.grant1` and the board's `write` are low. At edge 8, `read` carries the LCD response. The controller still drives the original byte on `dma.data`. The granted write decrements `dma.remaining`.

In live mode, break on **dma.done**, **After edge**, **Rises**. With no external stalls, the first transfer finishes at edge 6373. It takes 2,560 reads and 2,560 writes. The LCD gets the other 1,253 bus slots. The controller stays idle until the next frame boundary at edge 280896. If a copy is still busy at a boundary it ignores the new start pulse.

## Memory map and timing

| Hex addresses | Contents |
| --- | --- |
| `0000–0FFF` | Day scene in cartridge ROM |
| `1000–1FFF` | Night scene in cartridge ROM |
| `8000–8FFF` | Video RAM, 4,096 bytes |
| Other addresses | Reads return zero. Writes have no effect. |

Each scene is 60 × 40 pixels with a 64-byte row stride. Each copy includes four padding bytes per row and leaves the last 1,536 bytes of RAM untouched. The LCD fetches byte `64 × floor(y / 4) + floor(x / 4)` from video RAM on the third clock of each visible dot. The [color converter](../../library/video/bgr233.fab) expands that byte to BGR555 for the fourth clock. This displays each source pixel as a 4 × 4 block on the 240 × 160 panel.

Only the [LCD timing](../gba_lcd/README.md#timing) follows the Game Boy Advance. This board uses a custom byte bus, memory map and transfer controller. The fixed priority and one-clock memory response make contention easy to inspect.

## Reproduce the recording

```sh
build/omega-program trace samples/dma/board.fab \
  --rom samples/dma/scene.rom --raster color lcd.dot lcd.line lcd.pixel 240 160 \
  --set 280896 night 1 --from 280897 --edges 282129 > build/dma_frame.ftrace
```

Run `make cartridges` to regenerate **build/scene.rom** with Omega. `make test` checks that it matches the [checked-in cartridge](scene.rom) byte for byte.
