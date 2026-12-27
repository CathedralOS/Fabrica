# Boot a Thumb cartridge

[Home](../../README.md) · [Board](board.fab) · [Processor](../../library/processors/README.md#thumb) · [Program](program.omg) · [Artwork](art.omg)

The cartridge checks its work RAM, reads a compressed picture from ROM, writes 38,400 pixels to video RAM, enables the LCD and waits for a key. Its Thumb program uses a 16-bit bus to move 32-bit words. You can [stop halfway through a four-pixel store](#inspect-a-four-pixel-store) and see which pixels have reached RAM.

![The startup screen and keypad load at edge 478018.](boot.png)

Five more cartridges use the same board to [animate a waterfall with LCD triggers](waterfall.md), [scroll a landscape with DMA3](train.md), [test all ten buttons](keypad.md), [plot its four hardware timers](scope.md) and [draw a road during each scan](road.md).

## Run it

Run `make demo` and open **build/thumb.html** in a current browser. Choose **Live mode**, leave the clock on **Fast** and press **Run**. The screen starts black. The program checks work RAM and fills video RAM before the first visible scan. Give it a few seconds.

Press **X** when the prompt appears. A rocket replaces the startup picture. Release and press **X** again to switch back. Holding the key through a redraw has no extra effect. The on-screen **Button A** switch latches, so switch it off to release it.

![The second picture after the cartridge has handled X and redrawn the screen.](rocket.png)

Hold **D** as you press **X** for a [grayscale redraw](grayscale.png). The program checks D once, when it detects X. D alone does nothing. Release both keys and press X again for color. To use the on-screen controls, set **Right** before **Button A**.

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

A mismatch branches to the unsupported instruction at `0x080000B6` and sets `cpu.fault` before the program can draw. On success, the CPU tests the individual bytes of a third halfword before drawing. Select `screen.color` to inspect the separate 65,536-word video bank. Its address 0 belongs to the top-left pixel.

## Watch a byte write

In **build/thumb.html**, choose **RAM**, select `work.value` and enter address `2`. This is the halfword at byte addresses `0x03000004` and `0x03000005`. Move to edge 36 and switch from **Before edge** to **After edge**. The low byte changes from `00` to `7F` while the high byte stays at `80`.

![A byte store merges 7F into the low byte of 8000.](bytes.png)

Each byte store takes one clock to read the old halfword and a second to write the result. Pin `cpu.data`, `work.value` and `work_data.merged` to compare the incoming byte, previous halfword and result.

| Edge | Operation |
| ---: | --- |
| 33 | `STRB` writes `80` to the odd address. The halfword becomes `0x8000`. |
| 36 | `STRB` drives `0x7F7F`. Only the low byte reaches RAM. The halfword becomes `0x807F`. |
| 38 | `LDRSB` reads the high byte into r3 as `0xFFFFFF80` (−128). |
| 43 | `LDRSH` reads the whole halfword into r3 as `0xFFFF807F` (−32,641). |
| 49 | Both comparisons passed. `STRH` clears the halfword in one clock. |

## Trace one key press

Open **build/thumb_key.html** to inspect the recorded transition with the startup picture already on screen. Press **B**, choose `action`, **Before edge** and **Rises**, then press **]**. Use the arrow keys to step through the following sequence. The instruction addresses in the table are byte offsets from `0x08000000`.

| Edge | Offset | What happens |
| ---: | ---: | --- |
| 478018 | `30` | `LDRB r4,[r1]` selects `0xEE` from the keypad value `0x03EE`. Bits 0 and 4 are low because X and D are down. |
| 478019–20 | `32–34` | `TST r4,r7` tests bit 0 and keeps the keypad byte in r4. Z is set, so `BNE` falls through. |
| 478021–22 | `36–38` | A left shift and `EORS` toggle bit 15 of r6 to select the other picture. |
| 478023–24 | `3A–3C` | `LSRS` copies bit 4 into C. `SBCS r7,r7` gives all ones because C is clear. With D released it would give zero. |
| 478025–26 | `3E–40` | Adding 30 to the display setting `0x0403` gives `0x0421`. `ANDS` keeps that multiplier in r7 for the whole redraw. |
| 478027–31 | `42–4A` | The program reads line 160, the first hidden line, and disables sampling. The panel retains its previous pixels. |
| 478033 | `04` | `ADR` puts the address of the pointer table, `0x0800008C`, in r1. |
| 478034–37 | `06` | `LDMIA r1!,{r2,r3}` reads the first image address into r2 and the video address into r3. The last read advances r1 by eight. |
| 478038 | `08` | Adding r6 selects the second image at `0x08008100`. |
| 478039 | `0A` | `LDR r4,[r2]` accepts the run length, one pixel. The PC and r4 stay put. |
| 478040 | `0A` | The second read supplies color `0x679F` from `0x08008102`. The core writes `0x679F0001` to r4 and advances the PC. |
| 478041–45 | `0C–14` | Shifts split the word into a count in r4 and a color in r5. The pointer advances four bytes. |

## Follow the two returns

Pin `cpu.r14`, `cpu.r13` and `cpu.pc`. A [long call](../../library/processors/README.md#high-registers-and-calls) writes the return address to r14, also called LR. The drawing routine needs LR for a nested call and r2 for its pixel counter. It saves both in work RAM.

![The nested call returns through LR while SP still points to the saved registers.](calls.png)

| Edge | Offset | What happens |
| ---: | ---: | --- |
| 478046–47 | `16–18` | `BL` calls the drawing routine at `4E`. LR holds `0x0800001B`. |
| 478048–51 | `4E` | `PUSH {r2,lr}` saves the next run pointer and the return address. SP moves down eight bytes to `0x03007FF4`. |
| 478052–53 | `50–52` | `TST` and `BEQ` skip conversion if r7 is zero. Here r7 holds the multiplier. |
| 478054–55 | `54–56` | The second `BL` calls the grayscale routine at `82`. LR now holds `0x08000059`. |
| 478056–58 | `82–86` | Two shifts isolate the green value, 28. `MULS r5,r7` produces `0x739C`. |
| 478059 | `88` | `BX lr` returns to the drawing routine at `58`. |
| 478070 | `7C` | The run has only one pixel. `STRH r5,[r3]` writes it to `0x06000000`. |
| 478072–75 | `80` | `POP {r2,pc}` restores r2. Reads and byte writes take two clocks. Halfword writes take one. |
| 478076–79 | `80` | The same instruction loads the saved link into PC, clears bit 0 and restores SP. |
| 478081 | `0A` | The next run starts at the address recovered in r2. |

At edge 478079, choose **RAM**, select `work.value` and enter address `16378`. The four halfwords starting there are `8104 0800 001B 0800` in hexadecimal. Read each pair low half first to get the next run pointer (`0x08008104`) and saved link (`0x0800001B`). Switch to **After edge**. PC returns to `0x0800001A`, SP rises to `0x03007FFC` and the four halfwords remain in RAM.

![The final POP read with the saved pointer and return address in work RAM.](stack.png)

## Inspect a four-pixel store

Set a **Before edge** breakpoint on `stall` **Rises** and press **]**. At edge 478115, choose **RAM**, select `screen.color` and inspect words 2–5. The first two already hold `0x0421`. The other two still show the startup color `0x1440`.

![The stalled instruction has written the first two pixels. The base register still points to pixel 2.](bus.png)

The second run starts at pixel 1 and contains 151 pixels. A halfword store at edge 478104 handles the odd starting pixel. That leaves 37 groups of four and one pair. The program places `0x04210421` in both r1 and r5. Each [`STMIA r3!,{r1,r5}`](../../library/processors/README.md#multiple-loads-and-stores) writes four pixels in order.

| Edge | What the bus does |
| ---: | --- |
| 478113–14 | Both halves of r1 reach pixels 2 and 3. The PC stays at offset `6E`. |
| 478115–17 | The low half of r5 waits at `0x06000008`. The request stays active with `cpu.second` and `write` low. |
| 478118 | The bus accepts the low half. Switch to **After edge** to see pixel 4 change. |
| 478119 | Pixel 5 changes. The CPU advances r3 from `0x06000004` to `0x0600000C` and PC to offset `70`. |

The last two bits of the run length tell the program how to finish. A shift by 31 at offset `74` sets carry for a leftover pair and clears Z for a leftover single. The pair store at `78` preserves both flags.

With no stalls, the program writes the last startup pixel at edge 146532. It uses 8,522 four-pixel stores, 1,091 pair stores and 2,130 singles. The LCD waits for vertical blanking before sampling the finished picture.

## Cartridge layout

Run `make cartridges` to build **build/thumb.rom** from [program.omg](program.omg) and [art.omg](art.omg). The [checked-in ROM](program.rom) is 65,536 bytes. Each 32 KiB half reserves the first 256 bytes. The first half contains the drawing code at `0000–0089`, four constants at `008C–009B`, the word check at `009C–00BD`, four more constants at `00C0–00CF`, the byte check at `00D0–00EF` and its expected value at `00F0–00F3`. The two image streams start at offsets `0100` and `8100`.

Each run is a 16-bit count and a 16-bit color, both little-endian. A zero word ends the image. Adjacent rows can share a run. The destination advances two bytes per pixel. The [framebuffer component](../../library/video/framebuffer.fab) addresses words, so the board drops the low address bit. Red occupies bits 0–4, green 5–9 and blue 10–14.

## Board interface

| Byte address | Operation |
| --- | --- |
| `03000000–03007FFF` | Read or write work RAM. Reads and byte writes take two clocks. Halfword writes take one. |
| `04000000–04000001` | Read or write display control. A byte write preserves the other byte. The board samples pixels only for `0403`, mode 3 with BG2 enabled. |
| `04000004–04000005` | Read live [LCD flags](../../library/video/README.md#display-status-and-interrupt-requests) and configure interrupt enables and the compare line (DISPSTAT). |
| `04000006–04000007` | Read the current LCD line, 0–227 (VCOUNT). |
| `040000D4–040000DF` | Program [DMA3](../../library/bus/README.md#gba-dma3) to copy halfwords or words over the data bus. |
| `04000100–0400010F` | Read counts and configure the [four timers](../../library/timing/README.md#gba-timers). |
| `04000130–04000131` | Read the ten active-low [buttons](keypad.md#controls) in KEYINPUT. |
| `04000132–04000133` | Select buttons and configure [keypad interrupts](../../library/bus/README.md#gba-keypad) in KEYCNT. |
| `04000200–04000203`, `04000208–04000209` | Read or write [IE, IF and IME](../../library/bus/README.md#gba-interrupt-registers). |
| `06000000–06012BFF` | Write one halfword per pixel, in row order. A byte store repeats the byte across the pixel. Bit 15 is ignored. |
| `08000000–0800FFFF` | Fetch instructions or read cartridge data. |

Unmapped data reads, including reads from the write-only video window, return zero. Unmapped stores have no effect. An out-of-range instruction fetch supplies the unsupported encoding `DE00`, which raises `cpu.fault`.

An [LCD trigger](waterfall.md) can start a transfer while the processor waits for work RAM. RAM checks the sampled word address before releasing a response to the current bus owner.

While `dma.busy` is high the DMA controller owns the data bus. It can read the cartridge and work RAM and write work RAM and video RAM. Unmapped reads return zero. DMA cannot access I/O registers. The [processor](../../library/processors/README.md#thumb) holds all state until the last write completes. The timers, keypad and LCD continue to run. A stalled DMA write keeps its destination and data until the bus accepts it. See the [train recording](train.md#follow-the-final-write).

The board uses a subset of ARMv4T Thumb, selected Game Boy Advance addresses and [LCD timing](../gba_lcd/README.md#timing). It starts in Thumb state at the cartridge base and has separate instruction and data ports. A long call takes two clocks. A [word transfer](../../library/processors/README.md#memory-and-faults) takes two accepted bus cycles. A register list takes two accepted cycles per register. Other supported instructions take one clock plus any wait states. A complete GBA boot would also require a BIOS, ARM state, more instructions and peripherals, and accurate pipeline and bus timing.
