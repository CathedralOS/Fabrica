# Physical Original Game Boy (`DMG-01`, `DMG-CPU-08` + `DMG-LCD-06` + `DMG-DC-CONV`) Hardware System

[Home](../../README.md) · [Projects Architecture](../../wiki/architecture/projects.md) · [Top-Level System](gb.omg)

`fabrica_gb` models the original 1989 **Nintendo Game Boy (`DMG-01`)** as a four-board multi-PCB physical handheld with its authentic `DMG-DC-CONV` `-19V` LCD bias converter, 21-pin mainboard-to-LCD ribbon cable, Sharp `DMG-CPU` (SM83/LR35902) silicon, 160×144 4-shade olive STN LCD, and physical power-switch mechanical cartridge interlock tab.

## Directory Map

```text
systems/gb/
├── build.omg                  # Package `fabrica_gb`
├── gb.omg                     # Entry point: `DmgSystem`, interlock power-on, SM83 stepping
├── board/
│   ├── board.omg              # `DmgBoardState` entry point
│   ├── pcb_layout.omg         # 4-board assembly (DMG-CPU-08, DMG-LCD-06, DMG-DC-CONV, DMG-JACK-01) + DFM verifier
│   └── power_rails.omg        # 4xAA / 6V DC shunt -> DMG-DC-CONV (+5V VDD, -19V VEE -> VR2 contrast), fading red LED
├── mechanics/
│   ├── mechanics.omg          # `DmgMechanicsState` entry point
│   └── dmg_housing.omg        # 90x148x32 mm gray brick + physical SW1 cartridge notch interlock tab
├── silicon/
│   ├── silicon.omg            # `DmgSiliconState` entry point
│   └── sm83.omg               # Sharp DMG-CPU (SM83/LR35902) core, 16-bit bus, 160x144 olive STN LCD, Square Ch1 APU
├── ports/
│   ├── ports.omg              # `DmgPorts` entry point
│   └── connectors.omg         # Literal 21-pin LIF LCD ribbon, 32-pin GB cart slot, DMG-JACK-01 speaker switch
├── geometry/
│   └── geometry.omg           # 3D gray brick inside-and-out ray/CSG renderer & multi-board fit checks
└── tests.omg                  # Hardware proofs (`DmgHardwareTests::run`)
```

## Verify

```sh
omega build --compare-tests systems/gb/build.omg
```
