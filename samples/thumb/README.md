# Boot a Thumb cartridge

[Home](../../README.md) · [Board](board.fab) · [Processor](../../library/processors/README.md#thumb) · [Program](program.omg) · [Artwork](art.omg)

The cartridge checks its work RAM, reads a compressed picture from ROM, writes 38,400 pixels to video RAM, enables the LCD and waits for a key. Its Thumb program uses a 16-bit bus to move 32-bit words. You can [stop between the two halves of a store](#inspect-a-stalled-word-store) and see one pixel change while its neighbor waits.

![The startup screen and keypad load at edge 478016.](boot.png)

## Run it

Run `make demo` and open **build/thumb.html** in a current browser. Choose **Live mode**, leave the clock on **Fast** and press **Run**. The screen starts black. The program checks work RAM and fills video RAM before the first visible scan. Give it a few seconds.

Press **X** when the prompt appears. A rocket replaces the startup picture. Release and press **X** again to switch back. Holding the key through a redraw has no extra effect. The on-screen **action** switch latches, so switch it off to release it.

![The second picture after the cartridge has handled X and redrawn the screen.](rocket.png)

Hold **D** as you press **X** for a [grayscale redraw](grayscale.png). The program checks D once, when it detects X. D alone does nothing. Release both keys and press X again for color. To use the on-screen controls, set **right** before **action**.

The cartridge takes the five green bits of each color and multiplies them by `0x0421` (1 + 32 + 1024). This copies green into all three channels. The CPU does the conversion once per run of pixels, before writing video RAM.

- Toggle **stall** to withhold the next data transfer. The processor holds the request and its registers. If the first half of a store has already reached RAM, it stays there. The LCD keeps scanning. Release **stall** to let the transfer complete.
- Assert **reset** to stop the processor and the display. Release it to fetch the first instruction again. Both RAM banks keep their contents until the program overwrites them.

## Check work RAM at startup

Open **build/thumb.html** and stay in the recording. Choose **RAM**, select `work.value` and enter address `16383`. Step to edge 18. The final two halfwords contain `0x5AA5` and `0xA55A`. Switch from **Before edge** to **After edge** to see `cpu.r3` receive the complete word `0xA55A5AA5`.

![The high half of the stack-relative load at the last address in work RAM.](work_ram.png)

The [32 KiB work RAM](../../library/bus/README.md#32-kib-work-ram) has 16,384 halfwords. The stack pointer (`cpu.r13`) starts at zero and the cartridge sets it to `0x03007FFC`, the last aligned word. The program writes both patterns before reading either one. That order catches a wiring error that makes the two addresses select the same storage.

| Edges | Operation |
| ---: | --- |
| 8–9 | `STR r2,[sp]` writes `0xA55A5AA5` at the top of the bank. |
| 13–14 | `STR r4,[r1]` writes its complement `0x5AA5A55A` at `0x03000000`. |
| 15–18 | `LDR r3,[sp]` presents each halfword address for a clock before accepting the data on edges 16 and 18. |
| 21–24 | `LDR r3,[r1]` reads the beginning of the bank. |

A mismatch branches to the unsupported instruction at `0x080000B6` and sets `cpu.fault` before the program can draw. On success, the CPU starts decoding the first picture. Select `screen.color` to inspect the separate 65,536-word video bank. Its address 0 belongs to the top-left pixel.

## Trace one key press

Open **build/thumb_key.html** to inspect the recorded transition with the startup picture already on screen. Press **B**, choose `action`, **Before edge** and **Rises**, then press **]**. Use the arrow keys to step through the following sequence. The instruction addresses in the table are byte offsets from `0x08000000`.

| Edge | Offset | What happens |
| ---: | ---: | --- |
| 478016 | `30` | `LDRH r4,[r1]` reads `0x03EE`. Bits 0 and 4 are low because X and D are down. |
| 478017–18 | `32–34` | `TST r4,r7` tests bit 0 and keeps the keypad word in r4. Z is set, so `BNE` falls through. |
| 478019–20 | `36–38` | A left shift and `EORS` toggle bit 15 of r6 to select the other picture. |
| 478021–22 | `3A–3C` | `LSRS` copies bit 4 into C. `SBCS r7,r7` gives all ones because C is clear. With D released it would give zero. |
| 478023–24 | `3E–40` | Adding 30 to the display setting `0x0403` gives `0x0421`. `ANDS` keeps that multiplier in r7 for the whole redraw. |
| 478025–29 | `42–4A` | The program reads line 160, the first hidden line, and disables sampling. The panel retains its previous pixels. |
| 478031–35 | `04–08` | Two literal loads supply the image and video addresses. Adding r6 selects the second image at `0x08008100`. |
| 478036 | `0A` | `LDR r4,[r2]` accepts the run length, one pixel. The PC and r4 stay put. |
| 478037 | `0A` | The second read supplies color `0x679F` from `0x08008102`. The core writes `0x679F0001` to r4 and advances the PC. |
| 478038–42 | `0C–14` | Shifts split the word into a count in r4 and a color in r5. The pointer advances four bytes. |

## Follow the two returns

Pin `cpu.r14`, `cpu.r13` and `cpu.pc`. A [long call](../../library/processors/README.md#high-registers-and-calls) writes the return address to r14, also called LR. The drawing routine needs LR for a nested call and r2 for its pixel counter. It saves both in work RAM.

![The nested call returns through LR while SP still points to the saved registers.](calls.png)

| Edge | Offset | What happens |
| ---: | ---: | --- |
| 478043–44 | `16–18` | `BL` calls the drawing routine at `4E`. LR holds `0x0800001B`. |
| 478045–48 | `4E` | `PUSH {r2,lr}` saves the next run pointer and the return address. SP moves down eight bytes to `0x03007FF4`. |
| 478049–50 | `50–52` | `TST` and `BEQ` skip conversion if r7 is zero. Here r7 holds the multiplier. |
| 478051–52 | `54–56` | The second `BL` calls the grayscale routine at `7E`. LR now holds `0x08000059`. |
| 478053–55 | `7E–82` | Two shifts isolate the green value, 28. `MULS r5,r7` produces `0x739C`. |
| 478056 | `84` | `BX lr` returns to the drawing routine at `58`. |
| 478063 | `78` | The run has only one pixel. `STRH r5,[r3]` writes it to `0x06000000`. |
| 478065–68 | `7C` | `POP {r2,pc}` restores r2. Each halfword read takes two clocks. |
| 478069–72 | `7C` | The same instruction loads the saved link into PC, clears bit 0 and restores SP. |
| 478074 | `0A` | The next run starts at the address recovered in r2. |

At edge 478072, choose **RAM**, select `work.value` and enter address `16378`. The four halfwords starting there are `8104 0800 001B 0800` in hexadecimal. Read each pair low half first to get the next run pointer (`0x08008104`) and saved link (`0x0800001B`). Switch to **After edge**. PC returns to `0x0800001A`, SP rises to `0x03007FFC` and the four halfwords remain in RAM.

![The final POP read with the saved pointer and return address in work RAM.](stack.png)

## Inspect a stalled word store

Set a **Before edge** breakpoint on `stall` **Rises**. Press **]** to reach edge 478106. Choose **RAM**, select `screen.color` and inspect words 2 and 3. Both will eventually hold `0x0421`, but only word 2 has changed so far.

![The second half of STR waits for three clocks before the next write pulse.](bus.png)

The second run starts at pixel 1 and contains 151 pixels. A halfword store at edge 478097 handles the odd starting pixel. That leaves 75 aligned pairs. The CPU duplicates the gray value in r5 to make `0x04210421`.

| Edge | What the bus does |
| ---: | --- |
| 478105 | `STR r5,[r3]` at offset `6C` writes the low half to `0x06000004` (pixel 2). |
| 478106–08 | `cpu.second` and `cpu.store` stay high. The address holds at `0x06000006`. With `stall` asserted, `write` stays low and pixel 3 keeps its old value. |
| 478109 | The bus accepts the high half. Switch to **After edge** to see pixel 3 change. The PC advances to offset `6E`. |

The LCD still shows the startup picture. The program waits for vertical blanking to reenable sampling once the entire picture is in RAM.

## Cartridge layout

Run `make cartridges` to build **build/thumb.rom** from [program.omg](program.omg) and [art.omg](art.omg). The [checked-in ROM](program.rom) is 65,536 bytes. Each 32 KiB half reserves the first 256 bytes. The first half contains the drawing code at `0000–0085`, its five constants at `0088–009B`, the startup check at `009C–00BD` and three more constants at `00C0–00CB`. The two image streams start at offsets `0100` and `8100`.

Each run is a 16-bit count and a 16-bit color, both little-endian. A zero word ends the image. Adjacent rows can share a run. A single pixel advances the destination by two bytes and a pair advances it by four. The [framebuffer component](../../library/video/framebuffer.fab) addresses words, so the board drops the low address bit. Red occupies bits 0–4, green 5–9 and blue 10–14.

## Board interface

| Byte address | Operation |
| --- | --- |
| `03000000–03007FFF` | Read or write work RAM. Each halfword read takes two clocks. |
| `04000000` | Read or write the display control register. The board samples pixels only for `0403`, mode 3 with BG2 enabled. |
| `04000006` | Read the current LCD line, 0–227. |
| `04000130` | Read the active-low keypad. X drives the A button on bit 0. D drives Right on bit 4. The other eight buttons stay released. |
| `06000000–06012BFF` | Write one halfword per pixel, in row order. Bit 15 is ignored. |
| `08000000–0800FFFF` | Fetch instructions or read cartridge halfwords. |

Unmapped data reads, including reads from the write-only video window, return zero. Unmapped stores have no effect. An out-of-range instruction fetch supplies the unsupported encoding `DE00`, which raises `cpu.fault`.

The board uses a subset of ARMv4T Thumb, selected Game Boy Advance addresses and [LCD timing](../gba_lcd/README.md#timing). It starts in Thumb state at the cartridge base and has separate instruction and data ports. A long call takes two clocks. A [word transfer](../../library/processors/README.md#memory-and-faults) takes two accepted bus cycles. A push or pop takes two accepted cycles per register. Other supported instructions take one clock plus any wait states. A complete GBA boot would also require a BIOS, ARM state, more instructions and peripherals, and accurate pipeline and bus timing.
