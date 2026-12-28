# Physical PlayStation 1 (`SCPH-1001` / `PU-8`) Hardware System

[Home](../../README.md) · [Projects Architecture](../../wiki/architecture/projects.md) · [Top-Level System](ps1.omg)

`fabrica_ps1` is a statically crash-free (`reaches none`) physical and digital model of the original North American **Sony PlayStation 1 (`SCPH-1001`, motherboard revision `PU-8`)** wired end-to-end from the PSU fuses and dual crystal oscillators through real `silicon_mips::r3000a` execution, mechanical `KSM-440ACM` optical disc spinning, GPU/SPU/DMA silicon, and out through the literal **12-pin Sony AV Multi-Out connector** to an external capture device.

## Architecture & Directory Map

```text
systems/ps1/
├── build.omg                  # Package `fabrica_ps1` (depends on Silicon core, memory, mips)
├── ps1.omg                    # Entry point: `Ps1System`, power-on, clock stepping, external AV capture
├── board/
│   ├── board.omg              # `Pu8BoardState` entry point
│   ├── pcb_layout.omg         # 260x185 mm 4-layer PU-8 PCB geometry, IC coordinates, netlist, dual-crystal clocks
│   └── power_rails.omg        # PSU (+7.5V, +5V, +3.5V), ICP fuses PS601..PS605, brownout detector
├── mechanics/
│   ├── mechanics.omg          # `Ps1MechanicsState` entry point
│   └── cd_spinner.omg         # KSM-440ACM spindle inertia, CLV 1x/2x RPM by radius, sled seek, lid interlock, Mode 2 Form 1 framing
├── silicon/
│   ├── silicon.omg            # Wires IC103 CXD8530CQ (R3000A), IC203 GPU, IC308 SPU, IC703 CDROM, DMA0..6, IRQ, Timers
│   ├── bus.omg                # Authentic 32-bit PS1 physical address map implementing `HardwareBus`
│   ├── gpu.omg                # CXD8561BQ GP0/GP1 command FIFO, FillRect, Mono/Gouraud triangles & quads, blits, VRAM
│   ├── dma_irq_timers.omg     # DMA6 OTC, DMA2 GPU Linked-List/Block, DMA3 CD-ROM, I_STAT/I_MASK, Timer0..2
│   ├── cdrom_ctrl.omg         # CXD2510Q/HC05 CD-ROM controller directly driving the physical KSM-440ACM drive
│   └── spu.omg                # CXD2925Q 24-voice SPU & 44.1 kHz stereo PCM synthesis
├── cables/
│   ├── cables.omg             # External cable harnesses entry point
│   └── av_multi_out.omg       # Literal 12-pin Sony AV Multi-Out connector, contact states, ExternalCaptureDevice
└── tests.omg                  # End-to-end hardware proofs (`Ps1HardwareTests::run`)
```

## Reference Hardware Map (`SCPH-1001` / `PU-8`)

| Designator | Part | Rail | Clock Domain | Responsibility |
| --- | --- | --- | --- | --- |
| `IC103` | `CXD8530CQ` | `+3.5V` (`PS602`) | `33.8688 MHz` (`X101`) | MIPS I R3000A CPU (`silicon_mips::r3000a`) |
| `IC203` | `CXD8561BQ` | `+3.5V` (`PS602`) | `53.203425 MHz` (`X201`) | GPU command FIFO, Gouraud rasterizer, RGB DAC |
| `IC308` | `CXD2925Q` | `+3.5V` (`PS602`) | `44.1 kHz` (`CPU / 768`) | 24-voice SPU stereo PCM synthesis |
| `IC703` | `CXD2510Q` | `+5.0V` (`PS605`) | `33.8688 MHz` | CD-ROM DSP & Servo commanding `KSM-440ACM` |
| `IC102` | `512 KiB ROM` | `+3.5V` (`PS602`) | `33.8688 MHz` | Boot BIOS Mask ROM at `0x1FC0_0000` (`0xBFC0_0000`) |
| `CN601` | `PSU Header` | `+7.5V/+5V/+3.5V` | — | Regulated PSU rails protected by `PS601`..`PS605` |
| `CN702` | `KSM-440ACM` | `+7.5V` (`PS603`) | Mechanical CLV | Optical sled, spindle motor, lid interlock switch |
| `CN501` | `AV Multi-Out` | `+5.0V` (`PS604`) | NTSC 240p | 12-pin analog RGB + C-Sync + stereo audio output |

## Verify

Run all hardware proofs across both the Psi interpreter and native execution:

```sh
omega build --compare-tests systems/ps1/build.omg
```
