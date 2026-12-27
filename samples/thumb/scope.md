# Plot the hardware timers

[Thumb board](README.md) · [Program](scope.omg) · [Cartridge](scope.rom) · [Timer registers](../../library/timing/README.md#gba-timers) · [Interrupt registers](../../library/bus/README.md#gba-interrupt-registers)

Run `make demo`, open **build/scope.html** and choose **Live mode** then **Run**. Leave the clock on **Fast**. After the plot appears, press **X** to double the periods. Release and press again to switch back. To inspect the first picture immediately, open **build/scope_frame.html**.

![A Thumb program plotting three counters on the simulated LCD.](scope.png)

The cartridge contains the [empty grid and labels](grid.omg). The processor reads the counters and draws each column in video RAM. Timer 0 divides the board clock by 64 and overflows every eight ticks. Each overflow advances timer 1 and requests a sample. Timers 2 and 3 count overflows of the preceding timer.

| Trace | Reload | Bit plotted | Period in samples |
| --- | --- | --- | --- |
| T1, cyan | `FFF8` or `FFF0` | 2 or 3 | 8 or 16 |
| T2, orange | `FFFC` | 1 | 32 or 64 |
| T3, purple | `FFFC` | 1 | 128 or 256 |

Each sample is 512 clocks apart during an unstalled sweep. At each change of level, the program draws a vertical stroke. After 192 samples it stops the timers, waits for a hidden line and enables the display. **X** changes timer 1's reload on the next sweep. Timer 0 keeps the same sample interval.

## Follow a request

The program enables timer 0 in IE and opens IME. It polls IF and writes a one to bit 3 to acknowledge a request. You can inspect the interrupt line while the CPU waits for the bus. The Thumb core does not yet enter an interrupt handler.

From the repository root, build a short recording of the 128th sample with a delayed acknowledgement.

```sh
build/omega-program trace samples/thumb/board.fab --rom samples/thumb/scope.rom \
  --from 247168 --edges 247520 --panel timers.overflow 4 1 \
  --set 247179 stall 1 --set 247185 stall 0 \
  --playback source/distribution/viewer/index.html > build/scope_irq.html
```

Open **build/scope_irq.html** and pin `timers.overflow`, `irq.pending`, `irq.line`, `stall`, `commit` and `timers.t0.phase`. Start at **Before edge**.

| Edge | What to look for |
| ---: | --- |
| 247174 | All four counters wrap together. Only timer 0 requests an interrupt. Switch to **After edge** to see IF become `0008` and the line rise. |
| 247179–247184 | The CPU holds its byte store to `04000202`. The write cannot commit. IF stays set while the prescaler advances. |
| 247185 | The store completes. After the edge, IF and the line clear. The program reads the counters and connects the three falling edges. |

IF holds one bit per source. A stall spanning several overflows can combine requests and cause the program to miss samples. The circuit models synchronous register behavior and uses the board's simplified instruction and transfer timing.

## Rebuild the ROM

`make cartridges` builds **build/scope.rom**. The [Omega generator](scope.omg) emits Thumb instructions, a literal pool and two grids starting at offsets `0200` and `8200`. The [shared cartridge writer](cartridge.omg) encodes each grid as little-endian count and color pairs followed by a zero word. The [original program](program.omg) uses the same writer and its original offsets.
