# Scroll a landscape with DMA3

[Board](board.fab) · [Thumb program](train.omg) · [Artwork](train_art.omg) · [Cartridge](train.rom) · [DMA3 registers](../../library/bus/README.md#gba-dma3)

Run `make demo` and open **build/train.html**. Choose **Live mode**, leave the clock on **Fast** and press **Run**. After a black startup scan, the train appears and the lake moves past the windows.

| Hold | Effect |
| --- | --- |
| X | Move five pixels per frame instead of one. |
| D | Reverse direction. Combine with X to reverse at full speed. |
| Z | Stop scrolling. The LCD and processor keep running. |

![Train at sunset with the final pixel write, DMA3 completion request and interrupt line visible below the LCD.](train.png)

## How the cartridge works

The [Omega generator](train.omg) builds a 64 KiB image. Run `make cartridges` to regenerate **build/train.rom**.

| Byte offset | Contents |
| --- | --- |
| `0000` | Thumb instructions and their literal pool |
| `0200` | Fixed picture as pairs of run length and BGR555 color, followed by a zero length |
| `2400` | 320 × 88 landscape, one little-endian halfword per pixel |

At startup the processor expands the fixed picture into video RAM with the LCD disabled. It enables DMA3 interrupts in IE and opens IME. On line 160 the processor begins copying the middle band, leaving the top 30 and bottom 42 rows untouched. It enables the display after the first copy.

On subsequent frames the program reads [KEYINPUT](keypad.md#controls) once at the start of vertical blank. Register `cpu.r7` holds the leftmost source column, wrapping at 320. Each of the 88 rows needs one or two DMA transfers. For example, starting at 315 copies columns 315–319 and then 0–234. At column 80 the first transfer fits exactly. The processor skips the second transfer entirely because a programmed count of zero means 65,536 units.

For each span the processor writes the two 32-bit addresses, a halfword count and the control register. A control value of `8000` starts an immediate halfword transfer with both addresses increasing. Only the last span gets `C000`, which also requests an interrupt on completion. The CPU pauses during each transfer. It resumes at the next instruction with its registers intact. The [LCD](../gba_lcd/README.md#timing) has its own video RAM read port and keeps scanning.

## Follow the final write

Open **build/train_frame.html**. Set a breakpoint on `dma.request`, choose **Before edge** and **Rises**, then press **]**. Step back six edges and watch `stall`, `write`, `dma.busy`, `dma.request`, `irq.line` and `pc`.

In this recording the program sampled X and D together, so the new column is 315. The display still shows the first scan at column zero. The next scan will pick up the new picture.

| Edge | What happens |
| --- | --- |
| 522840 | The controller reads the last source halfword at `0800FF54`. |
| 522841–522846 | The bus denies the final write to `0600DD3E`. The controller holds its payload and `dma.remaining` stays at one. The CPU is at offset `00C2`. |
| 522847 | The write succeeds. `dma.request` pulses, IF bit 11 latches and `irq.line` rises. DMA releases the bus. |
| 522848 | The processor retires the held `ADDS` instruction. The PC advances to offset `00C4`. |
| 522856 | The processor reads the high byte of IF and sees bit 3 set. |
| 522859 | A byte store of `08` to `04000203` acknowledges DMA3 and the interrupt line falls. |

The program polls IF. The core does not enter an ARM exception handler. The CPU waits for VBlank in software and launches immediate transfers. The [waterfall cartridge](waterfall.md) uses hardware triggers. Competing DMA channels and cartridge wait-state timing remain open work.
