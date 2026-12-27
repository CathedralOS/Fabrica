# Boot a Thumb cartridge

[Home](../../README.md) · [Board](board.fab) · [Processor](../../library/processors/README.md#thumb) · [Program](program.omg) · [Artwork](art.omg)

The cartridge starts with 45 Thumb instructions. They read a compressed picture from ROM, write 38,400 halfwords to video RAM, enable the LCD and wait for a key. The second picture uses the same drawing loop. You can follow the key press from the external input to the branch and the first pixel store.

![The startup screen and keypad load at edge 478016.](boot.png)

## Run it

Run `make demo` and open **build/thumb.html** in a current browser. Choose **Live mode**, leave the clock on **Fast** and press **Run**. The screen starts black. The program fills video RAM before the first visible scan. Give it a few seconds.

Press **X** when the prompt appears. A rocket replaces the startup picture. Release and press **X** again to switch back. Holding the key through a redraw has no extra effect. The on-screen **action** switch latches, so switch it off to release it.

![The second picture after the cartridge has handled X and redrawn the screen.](rocket.png)

- Toggle **stall** to withhold the next data transfer. The processor holds the request and its registers. The LCD keeps scanning. Release **stall** to let the transfer complete.
- Assert **reset** to stop the processor and the display. Release it to fetch the first instruction again. The RAM bank keeps its contents until the program overwrites them.

## Trace one key press

Open **build/thumb_key.html** to inspect the recorded transition with the startup picture already on screen. Press **B**, choose `action`, **Before edge** and **Rises**, then press **]**. Use the arrow keys to step through the following sequence. The instruction addresses in the table are byte offsets from `0x08000000`.

| Edge | Offset | What happens |
| ---: | ---: | --- |
| 478016 | `42` | `LDRH r4,[r1]` reads `0x03FE`. Bit 0 is low because X is down. |
| 478017 | `44` | `LSLS r4,r4,#31` moves bit 0 into the sign position. The result is zero, so Z is set. |
| 478018 | `46` | `BNE` falls through. With the key released, it would branch back to `42`. |
| 478021 | `4C` | Subtracting the old offset from `0x8000` selects the second image. |
| 478022 | `4E` | The program reads line 160, the first hidden line. |
| 478026 | `56` | A halfword store disables sampling. The panel retains its previous pixels. |
| 478035 | `1A` | The drawing loop reads the first run length from `0x08008100`. |
| 478040 | `24` | `STRH r5,[r3]` writes the first color to `0x06000000`. |

Choose **RAM** and inspect address 0 before and after the last edge. The value changes while the picture stays on screen. The program waits until vertical blanking to reenable sampling once the entire picture is in RAM.

## Cartridge layout

Run `make cartridges` to build **build/thumb.rom** from [program.omg](program.omg) and [art.omg](art.omg). The [checked-in ROM](program.rom) is 65,536 bytes. Each 32 KiB half reserves the first 256 bytes. The first half begins with the little-endian instruction listing. The two image streams start at offsets `0100` and `8100`.

Each run is a 16-bit count and a 16-bit color, both little-endian. A zero count ends the image. Adjacent rows can share a run. The CPU increments the destination by two bytes for each store. The [framebuffer component](../../library/video/framebuffer.fab) addresses words, so the board drops the low address bit. Red occupies bits 0–4, green 5–9 and blue 10–14.

## Board interface

| Byte address | Operation |
| --- | --- |
| `04000000` | Read or write the display control register. The board samples pixels only for `0403`, mode 3 with BG2 enabled. |
| `04000006` | Read the current LCD line, 0–227. |
| `04000130` | Read the active-low keypad. X drives the A button on bit 0. The other nine buttons stay released. |
| `06000000–06012BFF` | Write one halfword per pixel, in row order. Bit 15 is ignored. |
| `08000000–0800FFFF` | Fetch instructions or read cartridge halfwords. |

Unmapped data reads, including reads from the write-only video window, return zero. Unmapped stores have no effect. An out-of-range instruction fetch supplies the unsupported encoding `DE00`, which raises `cpu.fault`.

The board uses a subset of ARMv4T Thumb, selected Game Boy Advance addresses and [LCD timing](../gba_lcd/README.md#timing). It starts in Thumb state at the cartridge base and has separate instruction and data ports. Each instruction takes one clock unless a data transfer stalls. A complete GBA boot would also require a BIOS, ARM state, more instructions and peripherals, and accurate pipeline and bus timing.
