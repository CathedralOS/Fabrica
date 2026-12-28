# Physical Game Boy Advance SP (`AGS-001` / `AGS-101`, `AGS-CPU-11` / `AGS-CPU-21`) Hardware System

[Home](../../README.md) · [Projects Architecture](../../wiki/architecture/projects.md) · [Top-Level System](gba_sp.omg)

`fabrica_gba_sp` models Nintendo's clamshell **Game Boy Advance SP** across both **AGS-001 (frontlit, `AGS-CPU-11`)** and **AGS-101 (dual-level backlit, `AGS-CPU-21`)** hardware revisions.

## Directory Map

```text
systems/gba_sp/
├── build.omg                  # Package `fabrica_gba_sp`
├── gba_sp.omg                 # Entry point: `GbaSpSystem`, power/brightness button, ARM7TDMI stepping
├── board/
│   ├── board.omg              # `AgsBoardState` entry point
│   ├── pcb_layout.omg         # 74.5x76.0x1.0 mm 4-layer PCB, 20-part BOM (U1..U5, Q1, F1/F2, EM8), DFM verifier
│   └── power_rails.omg        # AGS-003 3.7V 600 mAh Li-Ion, MM1581A charger + LED2 amber, AGS-001/101 light rails
├── mechanics/
│   ├── mechanics.omg          # `AgsMechanicsState` entry point
│   └── clamshell.omg          # 82.0x84.6x24.3 mm folded shell, 0..125..165 deg barrel hinge, ribbon radius, tactile domes
├── silicon/
│   └── silicon.omg            # Real `silicon_arm::arm7tdmi` + GBA bus/PPU/APU via shared `fabrica_gba::silicon::agb_soc`
├── ports/
│   ├── ports.omg              # External port facade
│   └── connectors.omg         # 6-pin EXT2 power/audio dongle (Pin 1 HP detect), EXT1 link, bottom 32-pin cart slot
├── geometry/
│   └── geometry.omg           # Articulated 3D clamshell renderer (open/closed/cutaway) & dimensional fit verifier
└── tests.omg                  # Hardware proofs (`GbaSpHardwareTests::run`)
```

## Verify

```sh
omega build --compare-tests systems/gba_sp/build.omg
```
