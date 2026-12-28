# Nintendo GameCube Flipper Hardware Board

[Home](../../README.md) · [VI timing](../../library/video/gc_vi.fab) · [PI interrupts](../../library/bus/gc_pi.fab) · [DI cover interlock](../../library/bus/gc_di.fab) · [Board circuit](board.fab)

This sample wires three reusable Nintendo GameCube Flipper hardware components onto one shared 32-bit MMIO bus:

| Component | File | Hardware Role |
| --- | --- | --- |
| `GcViTiming` | `library/video/gc_vi.fab` | NTSC 525 half-line video timing generator (858 dots × 525 lines, active 640×480, HBlank/VBlank flags, programmable `DI0` compare pulse, frame pulse) |
| `GcPiIrq` | `library/bus/gc_pi.fab` | Processor Interface interrupt controller (`INTCSR` `0x0C003000` sticky write-1-to-clear cause latch, `INTMSK` `0x0C003004` mask register, `irq_out` asserted when `(cause & mask) != 0`) |
| `GcDiControl` | `library/bus/gc_di.fab` | Disc Interface optical drive DMA control & physical lid interlock (`DISR` `0x0C006000`, `DICVR` `0x0C006004`, `DILENGTH` `0x0C006014`, `DICR` `0x0C00601C`) |

## Physical Lid Interlock Behavior

Opening the physical `cover_open` sensor pin immediately:
1. Reflects live status in `DICVR` bit 0 and latches `CVRINT` (bit 2) on rising edge.
2. Rejects any new `TSTART` DMA launch with `DEINT` (`DISR` bit 2).
3. Aborts an active in-flight `TSTART` transfer on the exact clock edge `cover_open` rises, clearing `busy` and `remaining`, latching `DEINT`, and propagating `PI_IRQ_DI` (bit 2) into `GcPiIrq` to assert `cpu_irq`.

## Verify

Run the package verification suite (compiles and simulates all three library components and the wired board through Fabrica's own circuit compiler and reference simulator):

```sh
omega build --compare-tests samples/gamecube/build.omg
```
