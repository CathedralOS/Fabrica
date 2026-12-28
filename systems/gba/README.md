# Physical Game Boy Advance (`AGB-001` / `AGB-CPU-01` & `AGB-CPU-10`) Hardware System

[Home](../../README.md) · [Projects Architecture](../../wiki/architecture/projects.md) · [Top-Level System](gba.omg)

`fabrica_gba` is a statically crash-free (`reaches none` across all board, power, mechanical, silicon, port, and manufacturing layers) physical, electrical, mechanical, digital, and 3D geometric model of Nintendo's **Game Boy Advance (`AGB-001`, motherboard revisions `AGB-CPU-01` 40-pin and `AGB-CPU-10` 32-pin)**.

## Architecture & Directory Map

```text
systems/gba/
├── build.omg                  # Package `fabrica_gba` (depends on electrical, viewport, Silicon core/memory/interconnects/arm)
├── gba.omg                    # Entry point: `GbaSystem`, power-on, clock stepping, audio routing
├── board/
│   ├── board.omg              # `AgbBoardState` entry point
│   ├── pcb_layout.omg         # 131.3x72.4x1.2 mm 4-layer FR-4 PCB, 19-part BOM, DFM verifier, X1 clock tree
│   └── power_rails.omg        # 2xAA -> SW1 -> F1 -> U4 REG AGB -> VDD3/VDD5/VDD15, sag, LED1 Green->Red, F2
├── mechanics/
│   ├── mechanics.omg          # `AgbMechanicsState` entry point
│   └── shell_controls.omg     # 144.5x82.0x24.5 mm shell, elastomer domes, L/R bumpers, VR1, 32-pin slot & SW2
├── silicon/
│   ├── silicon.omg            # `AgbSiliconState` entry point bridging board/mechanics/ports to SoC
│   └── agb_soc.omg            # Real `silicon_arm::arm7tdmi` + authentic 32-bit GBA bus/PPU/APU/DMA3/Timer0/IRQ/SIO
├── ports/
│   ├── ports.omg              # `AgbPortHarness` entry point
│   └── connectors.omg         # Literal 32-pin Game Pak, 6-pin EXT Link Port, 3.5mm TRS J1 + SP1 speaker switch
├── geometry/
│   └── geometry.omg           # 3D inside-and-out ray/CSG renderer (live LCD), fit checks, Gerber/BOM/STL exporters
└── tests.omg                  # End-to-end hardware proofs (`GbaHardwareTests::run`)
```

## Reference Hardware Map (`AGB-CPU-01` / `AGB-CPU-10`)

| Designator | Part | Rail | Clock / Function |
| --- | --- | --- | --- |
| `U1` | `CPU AGB` (Sharp ARM7TDMI SoC, 128-pin QFP) | `VDD3` (+3.3V) | `16.777216 MHz` (4× `X1`), PPU, APU, DMA, Timers |
| `U2` | `256 KiB EWRAM` (128K×16 SRAM, 44-pin TSOP) | `VDD3` (+3.3V) | External 16-bit Work RAM at `0x0200_0000` |
| `U3` | `IR3E09N` LCD Bias Generator (24-pin SSOP) | `VDD15` (+13.6V / -15V) | TFT LCD gate/source bias rails |
| `U4` | `REG AGB` (Mitsumi `MM1514X`, 20-pin SSOP) | `VBAT` (2×AA 3.0V) | DC-DC boost/buck regulator & low-battery comparator |
| `U5` | `AMP AGB` Audio Amplifier (16-pin SSOP) | `VDD5` (+5.0V) | Stereo headphone + mono internal speaker amp |
| `X1` | `4.194304 MHz` SMD Quartz Crystal | `VDD3` | Master crystal feeding `U1` PLL ×4 (`16.777216 MHz`) |
| `F1` / `F2` | Main Battery Fuse / Cart & Link Fuse | `VBAT` / `VDD3` | Overcurrent protection isolating rails |
| `SW1` / `SW2` | Power Slide / 3.3V-5V Cart Notch Switch | `VBAT` / `VDD3` | Main power & GBA (3.3V) vs GB/GBC (5.0V) select |
| `VR1` | Volume Thumbwheel Potentiometer | Audio | Continuous attenuation into `U5 AMP AGB` |
| `P1` / `P2` / `P3` | 32-pin Game Pak / 40-or-32-pin LCD / 6-pin EXT | `VDD3`/`VDD5`/`VDD15` | Cartridge edge bus, TFT FPC, multiplayer link |
| `J1` / `SP1` | 3.5mm TRS Jack / 23mm 8Ω 1W Speaker | `VDD5` | Mechanical speaker disconnect on TRS plug insert |
| `BT1` / `BT2` / `LED1` | 2×AA Terminals / Bicolor Green-Red LED | `VBAT` / `VDD3` | Battery power & <= 2.25V low-battery indicator |

## Verify

```sh
omega build --compare-tests systems/gba/build.omg
```
