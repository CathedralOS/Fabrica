# Boot a Thumb cartridge

[Home](../../README.md) · [Board](board.fab) · [Processor](../../library/processors/README.md#thumb) · [Program](program.omg) · [Artwork](art.omg)

The cartridge starts with 61 halfwords of Thumb code. The program reads a compressed picture from ROM, writes 38,400 halfwords to video RAM, enables the LCD and waits for a key. The second picture uses the same drawing loop. You can follow the key press from the external input to the branch and the first pixel store.

![The startup screen and keypad load at edge 478017.](boot.png)

## Run it

Run `make demo` and open **build/thumb.html** in a current browser. Choose **Live mode**, leave the clock on **Fast** and press **Run**. The screen starts black. The program fills video RAM before the first visible scan. Give it a few seconds.

Press **X** when the prompt appears. A rocket replaces the startup picture. Release and press **X** again to switch back. Holding the key through a redraw has no extra effect. The on-screen **action** switch latches, so switch it off to release it.

![The second picture after the cartridge has handled X and redrawn the screen.](rocket.png)

Hold **D** as you press **X** for a [grayscale redraw](grayscale.png). The program checks D once, when it detects X. D alone does nothing. Release both keys and press X again for color. To use the on-screen controls, set **right** before **action**.

The cartridge takes the five green bits of each color and multiplies them by `0x0421` (1 + 32 + 1024). This copies green into all three channels. The CPU does the conversion once per run of pixels, before writing video RAM.

- Toggle **stall** to withhold the next data transfer. The processor holds the request and its registers. The LCD keeps scanning. Release **stall** to let the transfer complete.
- Assert **reset** to stop the processor and the display. Release it to fetch the first instruction again. The RAM bank keeps its contents until the program overwrites them.

## Trace one key press

Open **build/thumb_key.html** to inspect the recorded transition with the startup picture already on screen. Press **B**, choose `action`, **Before edge** and **Rises**, then press **]**. Use the arrow keys to step through the following sequence. The instruction addresses in the table are byte offsets from `0x08000000`.

| Edge | Offset | What happens |
| ---: | ---: | --- |
| 478017 | `40` | `LDRH r4,[r1]` reads `0x03EE`. Bits 0 and 4 are low because X and D are down. |
| 478018 | `42` | `TST r4,r7` tests bit 0, sets Z and keeps the keypad word in r4. |
| 478019 | `44` | `BNE` falls through. With X released it would branch back to `40`. |
| 478020–21 | `46–48` | A left shift and `EORS` toggle bit 15 of r6 to select the other picture. |
| 478022 | `4A` | `LSRS r4,r4,#5` copies bit 4 into C. |
| 478023 | `4C` | `SBCS r7,r7` gives all ones because C is clear. With D released it would give zero. |
| 478024–25 | `4E–50` | Adding 30 to the display setting `0x0403` gives `0x0421`. `ANDS` keeps that multiplier in r7 for the whole redraw. |
| 478026 | `52` | The program reads line 160, the first hidden line. |
| 478030 | `5A` | A halfword store disables sampling. The panel retains its previous pixels. |
| 478039 | `1A` | The drawing loop reads the first run length from `0x08008100`. It is one pixel. |
| 478042 | `20` | The first color is `0x679F`. |

## Follow the two returns

Pin `cpu.r14`, `cpu.r8` and `cpu.pc`. A [long call](../../library/processors/README.md#high-registers-and-calls) writes the return address to r14, also called LR. The low bit marks a Thumb address. Watch what happens when the drawing routine makes a second call.

![The link register changes while r8 holds the outer return address.](calls.png)

| Edge | Offset | What happens |
| ---: | ---: | --- |
| 478044–45 | `24–26` | `BL` calls the drawing routine at `5E`. LR holds `0x08000029`. |
| 478046 | `5E` | `MOV r8,lr` saves the outer return address. |
| 478047–48 | `60–62` | `TST` and `BEQ` skip conversion if r7 is zero. Here r7 holds the multiplier. |
| 478049–50 | `64–66` | Both keys are released. The second `BL` calls the grayscale routine at `72`. LR now holds `0x08000069`. |
| 478051–52 | `72–74` | Two shifts isolate the green value, 28. |
| 478053 | `76` | `MULS r5,r7` produces `0x739C`. Look at `cpu.ops.product` before the edge and `cpu.r5` after it. |
| 478054 | `78` | `BX lr` returns to the store at `68`. |
| 478055 | `68` | `STRH r5,[r3]` writes the gray pixel to `0x06000000`. |
| 478056–58 | `6A–6E` | The program advances r3 by two and decrements r4. The run is complete. |
| 478059 | `70` | `BX r8` returns to `28`, where the program branches back for the next run. |

Choose **RAM** and inspect address 0 before and after edge 478055. The value changes while the picture stays on screen. The program waits until vertical blanking to reenable sampling once the entire picture is in RAM.

## Cartridge layout

Run `make cartridges` to build **build/thumb.rom** from [program.omg](program.omg) and [art.omg](art.omg). The [checked-in ROM](program.rom) is 65,536 bytes. Each 32 KiB half reserves the first 256 bytes. The first half begins with the little-endian instruction listing. The two image streams start at offsets `0100` and `8100`.

Each run is a 16-bit count and a 16-bit color, both little-endian. A zero count ends the image. Adjacent rows can share a run. The CPU increments the destination by two bytes for each store. The [framebuffer component](../../library/video/framebuffer.fab) addresses words, so the board drops the low address bit. Red occupies bits 0–4, green 5–9 and blue 10–14.

## Board interface

| Byte address | Operation |
| --- | --- |
| `04000000` | Read or write the display control register. The board samples pixels only for `0403`, mode 3 with BG2 enabled. |
| `04000006` | Read the current LCD line, 0–227. |
| `04000130` | Read the active-low keypad. X drives the A button on bit 0. D drives Right on bit 4. The other eight buttons stay released. |
| `06000000–06012BFF` | Write one halfword per pixel, in row order. Bit 15 is ignored. |
| `08000000–0800FFFF` | Fetch instructions or read cartridge halfwords. |

Unmapped data reads, including reads from the write-only video window, return zero. Unmapped stores have no effect. An out-of-range instruction fetch supplies the unsupported encoding `DE00`, which raises `cpu.fault`.

The board uses a subset of ARMv4T Thumb, selected Game Boy Advance addresses and [LCD timing](../gba_lcd/README.md#timing). It starts in Thumb state at the cartridge base and has separate instruction and data ports. The processor executes one halfword per clock unless a data transfer stalls. A long call occupies two halfwords. A complete GBA boot would also require a BIOS, ARM state, more instructions and peripherals, and accurate pipeline and bus timing.
