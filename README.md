# Fabrica

Fabrica is a digital hardware workbench written in [Omega](https://github.com/CathedralOS/Omega). Describe a circuit, simulate it one edge at a time, and inspect the results on the desktop or in a portable preview. Change an input or swap a ROM to see which signals and pixels change.

For headless design and qualification, start with the [hardware factory](source/factory/README.md) or [screen a binary STL](source/platform/headless/README.md#screen-a-finished-part). Apply [assembly and process checks](source/design/README.md) to finished solids, retain [manufacturing features](source/geometry/solid_kernel/README.md), and export a [manifest, measurements and physical trial sheet](source/factory/qualification/README.md). The core works in caller-owned storage. It requires no GUI or emulator.

The [project architecture](wiki/architecture/projects.md) describes the planned physical workbench, from programmable devices and [Omega scripting](wiki/design/scripting.md) to [3D inspection](wiki/design/workbench.md#visibility-and-interaction) and [manufacturing](wiki/design/physical_design.md). The examples below run today on the digital simulator.

![The Thumb cartridge startup screen, CPU registers and a keypad read.](samples/thumb/boot.png)

## Run the samples

On **macOS ARM64** or **Linux x86-64 / ARM64**, install [Omega](https://github.com/CathedralOS/Omega/blob/main/wiki/installation.md) and Make, with sibling checkouts of [Vector](https://github.com/CathedralOS/Vector), [Scribe](https://github.com/CathedralOS/Scribe), [Gui](https://github.com/CathedralOS/Gui), and [Gpu](https://github.com/CathedralOS/Gpu) beside `Fabrica` for the native/Wasm workbench UI and hardware Metal GPU backend. (`Fabrica` itself has zero dependency on console emulators; the full sculpted AGB-001 Game Boy Advance workbench built on `Fabrica` lives in [`CathedralOS/Atlantis`](https://github.com/CathedralOS/Atlantis) under `apps/agb001/`.) If you built Omega from source, export `OMEGA_LIBRARY_ROOT` pointing to its `source/library` directory and put the compiler on your path (or pass `OMEGA=/path/to/omega`).

```sh
make flashlight-preview
```

- **Programmable Flashlight** ([guide](samples/flashlight/README.md)): Run `make flashlight-desktop` and launch **`build/flashlight-desktop`** (native Metal GPU via `CathedralOS/Gpu`, supports `--firmware FILE`), or run `make flashlight-preview` and open **`build/flashlight.html`** offline (full-screen WebGPU PBR + Canvas 2D fallback). Unifies the dimensioned `Turning` barrel/cap CAD housing, JEDEC-modeled 22-trace DRC/continuity-clean PCB, `mV`/`µA` DC electrical network, 256-step causal LED replay, live 3D/PCB/Fit/Logic views, and direct pure-Omega **3MF and nine-file bare-board `gerbers.zip`** export (also via `make flashlight-print`).
- **Headless Agent CLI (`fabrica-headless`)**: Run `make fabrica-headless` to build **`build/fabrica-headless`**, supporting `inspect`, `render`, `kicad`, `kicad-check`, `kicad-render`, and `fab-pack` ([bare-board Gerbers](source/manufacturing/README.md#bare-board-gerbers-and-machining) with solder mask, silkscreen, outline and separate drill files) for deterministic LLM/agent hardware workflows.
- **Sculpted AGB-001 GBA Workbench (`Atlantis/apps/agb001/`)**: Built cleanly on top of `Fabrica`'s 64-segment organic double-walled hollow CAD shells (Gauss-watertight 3MF/STL/OBJ), hardware triangle-mesh PBR renderer, 4-layer `AGB-CPU-01` + Game Pak PCB (`In1.Cu` GND + `In2.Cu` VDD33 planes, 11-file bare-board `gerbers.zip` + KiCad 8 `.kicad_pcb`), and 32-pin cartridge bus/RTL inspector alongside `CathedralOS/Atlantis` + `CathedralOS/Silicon`. Run `make -C ../Atlantis agb001-preview` and open **`../Atlantis/build/agb001.html`** in any browser (drag-and-drop `.gba` / `.zip` ROMs at full Tier 1 speed!), or `make -C ../Atlantis agb001-export` to emit the manufacturing pack into **`../Atlantis/build/agb001_mfg/`**.
- **Reference Handheld Systems (`systems/{gba,gba_sp,gb}/`)**: Verified pure-Omega physical + PCB + power-tree models for the AGB-001 Game Boy Advance, AGS-001/101 Game Boy Advance SP (clamshell hinge kinematics + 4-layer board), and DMG-01 Game Boy.

```sh
make demo
```

For a first look at a single register, run `make counter-preview` with Node.js installed and open **`build/counter.html`**. The [counter scenario](samples/counter/README.md) runs an Omega script and checks two WebAssembly implementations on every edge.

Run `make handheld-scenario` with Node.js installed and open **`build/handheld-scenario.html`**. Choose **Play** to see an [Omega script](samples/handheld/README.md#run-the-button-scenario) press and release a handheld button as the CPU reaches each input check.

Open **`build/thumb.html`** in a current browser. Choose **Live mode** and **Run**. The [Thumb cartridge](samples/thumb/README.md) [checks both ends of work RAM](samples/thumb/README.md#check-work-ram-at-startup), [tests byte writes](samples/thumb/README.md#watch-a-byte-write), fills video RAM and turns on the LCD. Press **X** when the prompt appears to switch pictures. Hold **D** as you press **X** to draw the next picture in grayscale. Each file contains the circuit evaluator or playback data it needs and works offline.

Open **`build/thumb_key.html`** to start with the picture already on screen. [Follow the keypad load](samples/thumb/README.md#trace-one-key-press) through two calls, [inspect the saved registers in work RAM](samples/thumb/README.md#follow-the-two-returns), then [pause halfway through a four-pixel store](samples/thumb/README.md#inspect-a-four-pixel-store).

Open **`build/waterfall.html`** and choose **Live mode** and **Run**. The [waterfall cartridge](samples/thumb/waterfall.md) streams a row of water on each horizontal blank and changes the spray on vertical blank. Hold **X** to speed up or **Z** to freeze the water. Inspect the first stalled write in **`build/waterfall_frame.html`**.

Open **`build/train.html`** and choose **Live mode** and **Run**. The [train cartridge](samples/thumb/train.md) uses DMA3 to scroll a mountain lake past the train. Hold **X** to speed up, **D** to reverse or **Z** to stop. Open **`build/train_frame.html`** to follow the last pixel transfer and the processor resuming.

Open **`build/keypad.html`** to [test all ten buttons](samples/thumb/keypad.md). Choose **Live mode** and **Run**. Hold **X** and tap **Z** to count A+B presses on the LCD. Step through **`build/keypad_frame.html`** to see why the interrupt stays pending while the bus is stalled.

Open **`build/road.html`** to watch a Thumb program [draw a moving road two lines ahead of the LCD](samples/thumb/road.md). Choose **Live mode** and **Run**. Hold **D** for the right lane and **X** for boost. Open **`build/road_frame.html`** to follow the VBlank request and keypad read.

Open **`build/scope.html`** to run a [timer cartridge](samples/thumb/scope.md). Timer 0 sets the sampling rate as the CPU plots the other three counters on the LCD. Press **X** to change the divider or open **`build/scope_frame.html`** to see the completed plot.

Choose **Save trace** to keep the [recent live history](source/distribution/viewer/README.md#saving-a-recording) as a binary `.ftrace` file. Drag it onto any current Fabrica viewer to inspect the same inputs, waveforms and pixels offline.

Open **`build/dma.html`** in a current browser. Choose **Live mode** and **Run** to watch a lighthouse appear as the [DMA controller](samples/dma/README.md) copies the picture from cartridge ROM into video RAM. Toggle **night** to switch scenes at the next frame.

Open **`build/dma_frame.html`** to start with the day scene already on screen. Press **End** and select a pixel on the first line to inspect the signal that supplied its night color.

Open **`build/sprites.html`** and choose **Display**, **Live mode** and **Run**. Hold **WASD** to steer the ship through five diamonds. **X** restarts the board.

To see how the [sprite hardware](library/video/README.md) detects contact, choose **Back to recording** and press **B**. Set a [breakpoint](source/distribution/viewer/README.md#signal-breakpoints) on `collision` with **Before edge** and **Rises**. Press **]** to jump to edge 890. The [sprite guide](samples/sprites/README.md) follows that pixel through the frame flag, CPU read and score update.

For a [full-resolution color framebuffer](samples/framebuffer/README.md), open **`build/framebuffer.html`**, choose **Live mode** and **Run**, then toggle **dusk**. The circuit writes one BGR555 word for each of the 38,400 pixels. Open **`build/framebuffer_frame.html`** to compare the image on the LCD with the next picture in video RAM.

For a [color LCD](samples/gba_lcd/README.md#run-the-color-board), open **`build/color.html`**, choose **Live mode** and **Run**. Toggle **hold** to stop sampling pixels while the scanner keeps running. Open **`build/color_frame.html`**, press **End** and click a pixel in the top three rows to trace the signal that supplied its color.

To watch a [240 × 160 test card](samples/gba_lcd/README.md#draw-the-test-card-live) appear one scanline at a time, open **`build/gba_lcd_live.html`**. Choose **Display**, **Live mode**, **Fast** and **Run**. Toggle **invert** to change the next frame. The circuit uses Game Boy Advance LCD timing and a monochrome pixel source.

To inspect a later frame, drop **`build/late_scroll.ftrace`** into the viewer and [follow the scroll counter through a wrap](samples/interrupts/README.md#inspect-a-scroll-wrap). The [CLI](wiki/design/trace.md#record-part-of-a-long-run) kept just 384 edges around the trigger at edge 65535.

For a smaller programmable handheld, open **`build/handheld.html`**. Choose **64 Hz**, then press **Home** and **Space** to watch the CPU draw a heart and invert it after a button press. Click a pixel to find the byte that controls it.

To control the board yourself, choose **Live mode** at the first complete picture and press **Run**. Toggle **button** to invert the display. Toggle it off and on again for another inversion. The CPU keeps executing past the end of the recording. Pause to inspect any recent edge, then choose **Back to recording** to return.

Use **Load ROM** with [rocket.rom](samples/handheld/rocket.rom) or [draw your own cartridge](samples/handheld/README.md#draw-another-cartridge). The [Cpu8 processor](library/processors/README.md) has 16 instructions, three cartridge read ports and a synchronous RAM interface.

For a shorter introduction, open **`build/cartridge_boot.html`** and follow the display controller through a 30-edge boot.

1. Step to edge 11. The LCD reads `0xA5`. Switch to **Before edge** and inspect `display_ready` to see why the next CPU write has to wait.
2. At edge 20 the display changes to `0x5A`. Rewind to edge 6, press **I**, set `controls_button` to 0 and choose **Run**. The second frame now stays at `0xA5`.
3. Choose **Reset run**, then try **Load ROM** with a different eight-byte [cartridge](samples/cartridge_boot/README.md#cartridge-contents).

The same command also builds these examples.

- **`build/lockstep.html`** runs [two Thumb processors in lockstep](samples/lockstep/README.md). At edge 16 the cores disagree. Check which store reaches RAM.
- **`build/blend.html`** mixes the [day and dusk lake palettes](samples/blend/README.md). Choose **Live mode** and **Run**. Hold **A** or **D** to move the transition, or hold **X** to add both layers at full strength. Open **`build/blend_frame.html`** to trace a pixel through the multipliers.
- **`build/gba_lcd.html`** shows the [Game Boy Advance LCD timing](samples/gba_lcd/README.md) around a frame boundary. Choose **Display** to see a 240 × 160 test card. Break on `lcd.frame` rising **Before edge** and follow the first 16 pixels of the next frame.
- **`build/interrupts.html`** runs an [interrupt-driven display](samples/interrupts/README.md). Choose **Display**, **Live mode** and **Run**. Pan with **WASD** and toggle **hide** to suppress the interrupt that draws the coordinates.
- **`build/tiles.html`** scrolls through a [256 × 256 village](samples/tiles/README.md) one pixel at a time. Choose **Display**, **Live mode** and **Run**. Use **WASD** to move and hold **X** for winter. Open **`build/tiles_overview.html`** to inspect the entire map.
- **`build/scrolling.html`** runs [CPU-controlled scrolling](samples/scrolling/README.md). Choose **Display**, **Live mode** and **Run**. Hold **WASD** to pan and **X** for the night scene. The CPU reads the buttons and writes the [display registers](library/bus/README.md) once per frame.
- **`build/life.html`** runs [Conway’s Game of Life](samples/life/README.md) on a 956-signal board. The 16 row circuits compute all 256 cells in parallel.
- **`build/animation.html`** streams [256 frames from a 64 KiB cartridge](samples/animation/README.md). Choose **Display**, then **Live mode** and **Run**. Toggle **reverse** to change direction. Set **scroll_x** to 13 and press **Enter** to shift the scene left by 13 pixels.
- **`build/ram.html`** demonstrates [two RAM banks](samples/ram/README.md). Change an address and see what happens when the circuit reads and writes the same word on one edge.
- **`build/dual_timer.html`** connects [two timer instances](samples/dual_timer/README.md) to a shared interrupt. Open either channel and follow its divider, counter and pending interrupt at the same edge.
- **`build/stopwatch.html`** runs a [single-digit stopwatch](samples/stopwatch/README.md) using the same [timing library](library/timing/). Change the pause input at edge 7 to see the display advance from 3 to 4.

The [viewer guide](source/distribution/viewer/README.md) covers signal selection, logic inspection, waveform navigation and input editing.

## Reuse a component

A `.fab` file can import components relative to its own directory. The [dual timer](samples/dual_timer/board.fab) imports the timer once and creates two independent channels.

```text
use ../../library/timing/timer.fab as timing

instance left timing.Timer left_enable left_reset ack
instance right timing.Timer right_enable right_reset ack
```

Run `build/omega-program check library/timing/timer.fab` to check a library by itself. See the [import guide](wiki/design/components.md#share-components-across-files) for a complete board. Saved circuits and browser demos run without source files.

## Run another circuit

`make` builds the CLI at `build/omega-program`. Commands accept [text source or a saved FAB1, FAB2, FAB3 or FAB4 circuit](wiki/design/artifact.md). The optional [signal origins](wiki/design/components.md#signal-origins) export requires a source board and includes all imported source files and paths. Diagnostics go to standard error. Redirect standard output to save a result.

```sh
fabrica=build/omega-program
$fabrica check samples/counter/counter.fab
$fabrica build samples/counter/counter.fab > build/counter.fabc
$fabrica origins samples/counter/counter.fab > build/counter.fso
$fabrica trace build/counter.fabc --edges 32 --set 8 reset 1 --set 9 reset 0 > build/counter.ftrace
$fabrica trace build/counter.fabc --viewer source/distribution/viewer/index.html > build/counter.html
$fabrica omega build/counter.fabc > build/counter.omg
$fabrica verilog build/counter.fabc > build/counter.sv
$fabrica wasm build/counter.fabc > build/counter.wasm
```

To [trace a RAM value](wiki/design/trace.md#trace-a-ram-value) from power-on, run `$fabrica ram samples/handheld/board.fab screen 16 after --address 2 --rom samples/handheld/program.rom`. This identifies the CPU signal and edge that wrote the first lit pixels.

The compiler expands [nested components](wiki/design/components.md) into single-clock circuits with up to 4,096 named 1–32 bit signals, registers, [wrapping multiplication](wiki/design/artifact.md#multiply-two-signals), [bit slicing and concatenation](wiki/design/artifact.md#split-and-join-a-bus), up to 64 KiB of asynchronous ROM and up to 262,144 words of synchronous RAM across banks of up to 65,536 words each. The browser can replay edits or continue executing a verified WebAssembly module with [live inputs](source/distribution/viewer/README.md#live-mode). The [cartridge example](samples/cartridge_boot/) is a small custom computer. Multiple clocks, component parameters and console-scale hardware remain open work.

## Verify a build

Run `make format` to apply Omega's built-in formatter to the build plan, source and samples. Use an Omega build with [the header clause rule](https://github.com/CathedralOS/Omega/pull/29278). It puts the opening brace on its own line after clauses such as `requires` and `terminates by`.

| Command | Coverage | Additional tools |
| --- | --- | --- |
| `make check-format` | Check Omega source formatting without changing files | Omega |
| `make test` | Native and Psi package tests (geometry/lofts, design, manufacturing/3MF/fab-pack, electrical, PCB/DRC/continuity/KiCad/JEDEC/assembly review, 3D/Mesh PBR rendering, multi-board Gui desktop UI, headless CLI, circuit, simulation, compilers), cartridge builds, CLI diagnostics, library imports, artifact round trips, display timing, memory behavior and WebAssembly comparisons | Node.js 18+ |
| `make test-gpu` | Hardware Metal GPU rendering verification via `CathedralOS/Gpu` under `MTL_DEBUG_LAYER=1` (PBR/X-Ray/Glacier pixel parity, `Gui/gpu` diamond composition, and Depth32Float triangle-mesh PBR pass) | Omega, macOS Metal |
| `make test-headless` | Build `build/fabrica-headless` and validate `inspect`, `render`, `kicad`, `kicad-check`, `kicad-render`, and two- and four-layer `fab-pack` ZIP outputs | Omega, Python 3 |
| `make test-flashlight` | Build WebGPU/Wasm offline preview, pure-Omega 3MF/Gerber CLI (`flashlight-print`), catalog, replay, `physical_test`, `view_check`, native/Psi verifier, and Python 3MF manifold checks | Omega, Node.js, Python 3, optionally lib3mf |
| `make test-counter` | Check native and Psi runs, compare both Wasm compilers against reference traces and test provider selection | Omega, Node.js |
| `make scenario-components` | [Export the counter and handheld scripts](wiki/design/scripting.md#export-the-scripts) as standalone Psi packages | Omega with Psi 330 |
| `make test-host OMEGA_REPO=/path/to/Omega` | Inspect suppliers and execute saved Psi in a [native scenario host](wiki/design/scripting.md#run-the-native-host) and test input, authority and execution limits | Omega with Psi 330, Node.js, Python 3, local Omega checkout, Git, tar, GNU timeout |
| `make compare-omega` | Compile the generated Omega evaluator and compare every signal with the reference simulator | Omega |
| `make compare-rtl` | Compare both clock phases for the sample boards, two ROM ports and operator fixtures | Python 3.10+, Verilator 5 and a C++ toolchain |
| `make test-viewer` | Browser navigation, input edits, cartridge changes, playback and live simulation against the CLI | Python 3, Node.js and Playwright with Chromium, optionally set `CHROMIUM` to the browser path |

## Architecture

The [source compiler](source/compiler/source-to-circuit/) and [binary loader](source/circuit/artifact.omg) share one verifier. A checked circuit feeds independent evaluators and exporters. The reference simulator owns the meaning of an edge. Session code schedules inputs. The CLI publishes [Omega Wire traces](source/platform/trace/record.omg) using the CompactBinary codec. The same bytes drive the standalone viewer and the headless checks. The viewer enables editing only after a full replay agrees with the recorded signals.

```mermaid
flowchart LR
    T[Board source] --> P[Project]
    L[Component libraries] --> P
    P --> C[Checked circuit]
    F[Saved circuit] <--> C
    C --> R[Reference simulator]
    C --> O[Omega evaluator]
    C --> H[SystemVerilog]
    C --> W[WebAssembly evaluator]
    R --> S[Session]
    S --> J[Omega Wire trace]
    J --> V[Browser workbench]
    W --> V
```

| Topic | Guide |
| --- | --- |
| Runnable hardware | [Game of Life](samples/life/README.md) · [Cartridge animation](samples/animation/README.md) · [Handheld and framebuffer](samples/handheld/README.md) · [Cartridge timing and expected pixels](samples/cartridge_boot/README.md) |
| Current formats | [Source and circuit formats](wiki/design/artifact.md) · [Trace and WebAssembly](wiki/design/trace.md) |
| Code generation | [Compiled Omega simulation](wiki/design/compiled_simulation.md) · [SystemVerilog](wiki/design/rtl.md) |
| Package ownership | [Repository architecture](wiki/architecture/repository_layout.md) · [Precedents](wiki/architecture/precedents.md) |
| Design direction | [Circuit language](wiki/design/circuit.md) · [Simulation](wiki/design/simulation.md) · [Workbench](wiki/design/workbench.md) · [3D & GPU Rendering](wiki/design/rendering.md) |
