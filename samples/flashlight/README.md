# Programmable flashlight

The programmable flashlight is a complete physical, electrical, PCB, digital, and printable device authored and rendered in pure Omega using **Manuscript**, **Scribe**, **Illumination**, `fabrica_rendering`, `fabrica_pcb`, `geometry`, `electrical`, and `fabrica_manufacturing`.

## Desktop and offline Wasm preview

Build and run natively on **macOS ARM64** or **Linux x86-64 / ARM64**:

```sh
make flashlight-desktop
build/flashlight-desktop
```

Or build the self-contained offline WebAssembly preview (with automatic **WebGPU** GPU acceleration and pure-Omega CPU software fallback):

```sh
make flashlight-preview
# Open build/flashlight.html in any modern browser
```

### Views and controls

Switch between four linked views in the top bar (or press **3**, **4**, **5**, **6**, or **Tab**):

- **3D** — Renders the dimensioned `housing.omg` barrel & cap (`Turning`), the 22-trace 2-layer `flashlight_pcb()`, two to-scale AA cells (Ø14.5 × 50.5 mm), contacts, clickable orange switch, and emissive LED scaled by real `mV`/`µA` current from `electrical/network.omg`.
- **PCB** — Interactive 2D vector layout of `flashlight_pcb()` (drawn with Illumination + Scribe) with live energized copper traces (`VBAT`, `VCC`, `LED_PIN`, `LED_ANODE`, `RST_N`), DRC status badge, and click-to-select footprints.
- **Fit** — Axial cross-section of the barrel, cap, and AA cell envelopes with worst-case micrometre clearances, interactive **Gap -50µm / +50µm** tuning (250 µm fails fit; 350–600 µm passes), and one-click **Export 3MF** (downloads directly from Wasm in the browser or writes `flashlight.3mf` on desktop).
- **Logic** — Live timing waveforms (`POWER`, `RESET`, `PC[1:0]`, `PIN`, `LED`), register/electrical cards, 256-step replay (**Rewind** / **Forward** / **Latest**), and causal **LED Explanation** attributing light state to the exact firmware opcode or blocking power fault.

| Input | Action |
| --- | --- |
| Left drag, right/middle drag, wheel | Orbit, pan, zoom |
| `W A S D`, `Q E` | Fly camera |
| Click a part, `F`, `R` | Select (clicking the 3D switch toggles power), focus, reset view |
| `Space`, `T`, `P` | Toggle power switch, step controller, cycle firmware preset |
| `1`, `2` | Cycle rear or front AA cell (`Seated` / `Reversed` / `Missing`) |
| `C`, `X`, `G` | Toggle cutaway, exploded view, or X-ray shell |
| `B` / `N` or `[` / `]` | Replay rewind / forward |
| `3` / `4` / `5` / `6` or `Tab` | Switch between 3D, PCB, Fit, and Logic views |
| `Esc` | Close desktop window |

### Boot a custom firmware byte

The [controller](controller.fab) executes one 8-bit image (four 2-bit opcodes: `00` Hold, `01` Set, `10` Clear, `11` Toggle). Launch the native desktop with any 1-byte binary file:

```sh
printf '\344' > build/controller.bin
build/flashlight-desktop --firmware build/controller.bin
```

## Pure-Omega 3MF and Gerber export

`make flashlight-print` builds and runs [print_cli.omg](print_cli.omg) (zero Node.js / JS required), checking worst-case print fit before writing `build/flashlight.3mf` (96-sided outward-wound watertight meshes) and RS-274X Gerber + Excellon drill, site inventory (`flashlight_inventory.csv`) and nine-file bare-board `flashlight_gerbers.zip` files under `build/flashlight/gerber/`:

```sh
make flashlight-print
make test-flashlight
```

Passing an invalid or failing gap (such as `250`) exits non-zero and leaves any existing output untouched.

## Verification

```sh
make test-flashlight
```

Runs the offline Wasm build, Omega Wire component catalog native/interpreted comparison, pure-Omega 3MF/Gerber export + pure-Omega `verify_print.omg` ZIP32/CRC-32/Gerber X2/Excellon verification, replay verifier, `physical_test`, headless 4-view + WebGPU/software `view_check`, and native + Psi power-loss verification.
