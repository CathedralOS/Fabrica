# Programmable flashlight

## Desktop

![Native Omega desktop rendering of the open flashlight with two AA cells, its board, switch, illuminated lens, component outline and live controller registers.](desktop.png)

Build and run the native window on Linux x86-64 with Omega and Make.

```sh
make flashlight-desktop
build/flashlight-desktop
```

The [window](desktop.omg), [interaction and simulation](view.omg), [camera](../../source/viewport/camera.omg), [projection](projection.omg), [ray intersections](ray.omg) and [assembly](assembly.omg) all run in Omega. No browser, Node.js or GPU is required. Click the orange switch to change the circuit. The rendered front lens shows the new LED state.

Select **Controller** in the outline and press **Tick** to follow the program counter and output pin. Select **Rear cell** and press **1** to see its position change. Clicking **Switch** in the list only selects it. Click the physical switch or press **Power** to operate it. The toolbar also offers **Cutaway**, **Explode**, **Focus** and **Reset**. Reset restores the camera.

During orbit or pan the model uses one sample per 3 × 3 block. The panels stay at full resolution. Releasing the button or losing focus redraws every pixel.

The [desktop panel](../../source/distribution/desktop/panel.omg) draws the [project inventory](inventory/inventory.omg) and formatted values. The [sample adapter](inspector.omg) maps part IDs to component IDs and reads the selected device state. The same inventory supplies the [wire exporter](catalog/main.omg).

| Input | Action |
| --- | --- |
| Left drag, right or middle drag, wheel | Orbit, pan, zoom |
| W A S D, Q E | Move the camera horizontally, forward and back, or vertically |
| Click a part, F, R | Select, frame selection, return home |
| Space, T | Flip the switch, step the controller |
| P | Load the next program and restart the controller |
| 1, 2 | Cycle the rear or front cell through seated, reversed and removed |
| C, X | Toggle the cutaway or exploded view |
| Esc | Close the window |

The desktop starts with Blink by default. Physical changes and **T** advance the clock. Loading a program resets the controller and evaluates its first edge. Navigation never advances the clock. The initial window is 1120 × 700. The drawing area supports 900 × 624 through 1280 × 800. The fixed panel fits this sample and uses a small ASCII font. Run `make test-flashlight-view` without a display to exercise rendering, panel selection, switch picking, live readings, power and camera movement.

### Boot a firmware file

The [controller](controller.fab) reads one binary byte. Each pair of bits encodes one instruction, starting at the low end. The codes 0, 1, 2 and 3 mean Hold, Set, Clear and Toggle. Any build tool can emit the byte. For a quick test, write `0xE4` and start the native window.

```sh
printf '\344' > build/controller.bin
build/flashlight-desktop --firmware build/controller.bin
```

Select **Firmware** in the outline. At startup the first slot holds the initial low pin. Press **Tick** to light the LED and again to clear it. The fourth tick toggles it back on. A missing path, empty input or extra byte produces a diagnostic and exit status 2 before the window opens.

**P** cycles through Blink, Steady, Fast blink, Short pulse and your launch byte if distinct. It keeps the switch, cells and camera in place. It never writes to the file.

## Offline preview

Run `make flashlight-preview` with Omega, Make, base64 and sed. Open **build/flashlight.html** offline. The desktop controls above also work here, except for closing the host window and reading a firmware file on launch. The preview starts with Blink and cycles the four presets with **P**.

The [shared workbench](workbench.omg) handles input and selection in Omega. The [Wasm entry](wasm.omg) writes a complete 1120 × 700 RGBA frame. The [host](../../source/distribution/desktop/wasm.html.in) allocates an opaque session and pixel buffer, forwards platform events and presents changed frames. Use `make flashlight-wasm` for the freestanding module alone.

Run `make test-flashlight-preview` with Pillow, Python Playwright and Chromium to compare startup against the native capture and test the controls offline. Set `CHROMIUM` to use an installed browser.

## Diagnostics

The sections below describe the separate diagnostic page. It still has browser-specific controls for source links, scoped schematics, replay and print fit.

Run `make flashlight-diagnostics` at the repository root with Omega, Make and Node.js installed. Open **build/flashlight-diagnostics.html** offline. The file contains both WebAssembly modules, a software renderer and the exact project sources shown by **Source**.

## Inspect the project

The [Omega catalog](catalog/main.omg) declares the placements, labels, component kinds and 18 read-only properties. The build writes [Omega Wire records](../../wiki/design/workbench.md#component-catalog) to `build/flashlight/components.fic` and embeds those same bytes in the offline page. Select **Source** to see the declarations.

In the browser console, `flashlight.components` returns the frozen inventory. Try `flashlight.components.filter(part => part.parent === 'controller')` to list the controller's children. From the repository root, run the following command to read the same inventory without a browser.

```sh
node -e "const {readComponentCatalog} = require('./source/distribution/inspector/catalog.js'); console.table(readComponentCatalog(require('node:fs').readFileSync('build/flashlight/components.fic')))"
```

In the browser, `flashlight.properties` lists the available fields. Inspect `flashlight.inspect().values.controller` to see the selected step's program counter, reset and pin. The [Omega reader](readings/reading.omg) also works headlessly. This example evaluates the first step using two seated cells, a closed switch and the Blink image.

```sh
node <<'JS'
const { readFileSync } = require('node:fs');
const { readInspectionCatalog } = require('./source/distribution/inspector/catalog.js');
const { readProperties } = require('./source/distribution/inspector/properties.js');
const { properties } = readInspectionCatalog(readFileSync('build/flashlight/components.fic'));
const moduleBytes = readFileSync('build/flashlight/browser/out/flashlight.wasm');
const { advance, read } = new WebAssembly.Instance(new WebAssembly.Module(moduleBytes)).exports;
const inputs = [1, 1, 1, 33];
const word = advance(0, ...inputs);
const values = readProperties(properties, (selector) => read(selector, word, ...inputs));
console.table(values.controller);
JS
```

The first step sets the output pin and advances the program counter to 1. Reset is 0. Querying another property leaves the step unchanged.

## Find the source of a reading

Select **Controller** and click the underlined **Program counter** label in Details. **Signal** highlights the register declaration in `controller.fab`. **Omega reading** jumps to the code that extracts the value from the selected step. Fields such as cell position only have an Omega reading. Opening source pauses playback. Press Escape to return to the same selection and step. The adjacent value controls still operate the device.

In the browser, `flashlight.locate('controller', 'pc')` returns the same two one-based locations. Each result is immutable. A missing signal is `null` and an unknown property returns `undefined`. Looking up a location leaves playback alone. After building the diagnostic page, run the same query headlessly from the repository root.

```sh
node <<'JS'
const { readFileSync } = require('node:fs');
const { readInspectionCatalog } = require('./source/distribution/inspector/catalog.js');
const { readSignalOrigins } = require('./source/distribution/inspector/origins.js');
const { flashlightLocations } = require('./samples/flashlight/locations.js');
const { properties } = readInspectionCatalog(readFileSync('build/flashlight/components.fic'));
const origins = readSignalOrigins(readFileSync('build/flashlight/controller.fso'));
const reader = readFileSync('samples/flashlight/readings/reading.omg', 'utf8');
const locate = flashlightLocations(properties, origins, reader);
console.log(locate('controller', 'pc'));
JS
```

The circuit compiler emits the [signal locations](../../wiki/design/components.md#signal-origins). The [flashlight adapter](locations.js) associates six reader symbols with circuit names and finds the matching selector constants and dispatch arms in [reading.omg](readings/reading.omg). These Omega links depend on the sample's spelling. Update the adapter if that code changes form. Publication rejects missing or ambiguous readings and stale controller source.

## Navigate the workbench

The **Outliner** lists the component instances. Search by name, use the arrow keys to navigate and press Enter to select. The **Details** panel displays the selected component's properties. Expand a property group to see its values and commands. Selecting a component preserves the current simulation edge.

- Select **Power supply → Rear cell** or **Front cell** to change its position.
- Select **Controller → Firmware** to change the program, load a local byte or inspect the instruction slots.
- Select **Controller** to see the registers and the last instruction. The highlighted instruction in **Firmware** executed on the current edge. The PC points to the next slot.
- Select **Housing → Check fit** for the dimensioned barrel and cap.
- Select **Flashlight** to return to the device summary.

**Schematic** opens the diagram for the selected component or its nearest ancestor with a diagram. At the top level, open **Power supply** or **Controller** with its corner arrow or a double-click. Select a block to see its properties. Click a boundary port to trace its signal on the parent sheet. The thicker lines show every branch of the signal, even while it is low. Use the breadcrumbs to go up without tracing. These diagrams trace logical dependencies at the current edge. The contacts and switch control a single ideal power signal.

### 3D viewport

On a laptop, select **Trackpad** in the lower left. Drag to orbit, hold Shift while dragging to pan, and scroll with two fingers to zoom. A short click picks a part or operates the physical switch.

The viewport takes focus immediately. Move with WASD and rise or descend with E or Q without holding a mouse button. The viewport highlights held keys. You can keep flying while you lift your finger between drags. Clicking another panel stops keyboard movement. Click the viewport to focus it again.

With Trackpad off, the viewport uses the following controls.

| Gesture | Action |
| --- | --- |
| Right drag | Look around continuously where pointer lock is available |
| Hold right button and scroll | Adjust flight speed |
| Hold right button and use R or F | Move up or down relative to the camera |
| Hold right button and use Z or C | Widen or narrow the field of view until release |
| Hold right button and use W A S D, Q or E | Fly, descend or rise |
| Left drag | Turn and move forward or back |
| Middle drag or left and right together | Pan |
| Alt + left drag | Orbit the pivot |
| Wheel or Alt + right drag | Dolly |
| F | Frame the selection from the viewport or focused tree |
| Touch drag or pinch | Orbit or zoom |

Hold the right mouse button over the assembly to fly. The viewport shows the current speed and highlights movement keys. Release the button to stop flying. Use the home icon to reset the camera. **X-ray** and **Explode** reveal internal parts without moving any simulated contact. **Controls** lists the gestures in the preview.

## Follow a power loss

1. The first edge has already run. Click the physical switch in **3D** to cut power. Click it again to execute slot zero. Selecting the switch in the Outliner or schematic only inspects it. Use **Details → Switch** to operate it there.
2. Select **Rear cell**. Choose **Run**, then change **Position** to **Removed** while the light is on. The next observation shows power blocked. Select **Controller** to confirm reset, PC zero and pin low.
3. Select the cell again and choose **Reversed**. The protected holder still blocks power. Switch to **Schematic** to see the cell, contacts and switch. Choose **Seated** to restart the program.
4. Open **Replay** to pause and inspect earlier steps. Drag the slider or use the previous step button. **Latest** and closing Replay both return to the most recent step. Stepping forward follows recorded edges and then continues execution. Changing an input in the past replaces later history. The preview keeps the last 4,096 observations in memory.

In the browser console, `flashlight.inspect()` returns a frozen snapshot of the current edge, physical inputs, image byte, PC, reset, pin, power and LED. This read does not issue commands.

## Explain the LED

Select **Flashlight** or **LED**. Press **Restart**, then **Step** once. The pin stays high because slot 1 executed Hold. Choose **Go to Set at step 1** in Details, then **Inspect firmware slot 0**. The inspector opens the slot that wrote the pin. **Latest** returns to the end of the recording. Following a link pauses playback and leaves the recorded steps intact.

A reset executes no firmware slot. Details lists every open switch, missing cell and reversed cell that blocks the supply. Follow the link to the affected component or, for multiple faults, inspect the supply. The model explains logical on/off state only. It cannot diagnose a physical LED failure.

Use `flashlight.explainLed()` for the selected step or pass an absolute step number. The same query works on a [headless session](replay.js). It returns a frozen result without moving the cursor. A step outside the retained window returns `undefined`.

```js
const { lit, cause, prior } = flashlight.explainLed();
if (prior?.tick) console.log(flashlight.explainLed(prior.tick));
if (cause.slot !== null) console.log(flashlight.locate('firmware', 'slot' + cause.slot));
for (const { owner, key, reason } of cause.blockers)
  console.log(owner, reason, flashlight.locate(owner, key));
```

- `cause` identifies the step, action, firmware byte, executed slot, incoming and resulting pin, and any supply blockers. Both Wasm implementations sample the opcode **before** the edge. The displayed PC has already advanced.
- Hold and Toggle depend on the incoming pin. `prior` identifies the closest preceding Set, Clear, Toggle or reset, skipping Holds. A Set still writes the pin when it was already high. A Toggle can lead to another Toggle. Follow the chain by querying each earlier step.
- At the start of a recording, `prior` can report `Initial` or `Checkpoint` with the known pin and a null step. A checkpoint cannot tell you what wrote that pin. Set, Clear and reset ignore the incoming pin, so their `prior` is null.

## Save and verify a replay

Choose **Replay → Save** to download `flashlight.flr`. The file includes all retained steps, the selected step and the firmware byte for each step, including any custom image. Camera settings, filenames and project sources stay local.

Choose **Replay → Open…** in another copy of the preview. Both Wasm builds rerun the entire window before replacing the current history. A failed check leaves your recording and selection intact. A successful import pauses at the saved step. Step forward to follow the recording, or change an input to try another outcome.

To verify a recording on Linux x86-64 without a browser, use the [native verifier](replay_main.omg) or Omega's interpreter.

```sh
make flashlight-replay
build/flashlight/replay/out/omega-program < flashlight.flr
build/flashlight/replay/out/omega-program --explain < flashlight.flr
omega run build/flashlight/replay/build.omg -- --explain < flashlight.flr
```

A successful run reports the number of steps, selected step and [observation word](#what-runs-where). Add `--explain` for the selected LED state and its immediate causes. The native program returns status 1 for malformed input, 2 for an observation mismatch and 3 for invalid options. A mismatch identifies the first affected step and withholds the explanation. The [Omega library](replay.omg) exposes the same check as `verify(bytes)`. Read `cause` and `prior` only on a valid result. `NONE` means there is no incoming dependency, `NO_SLOT` means no instruction was executed, and a zero tick identifies a boundary or absent cause.

In the browser, `flashlight.recording()` returns an independent byte array without pausing or changing selection. The [headless test](../../tests/replay.cjs) demonstrates creating, restoring and forking a session with the same [JavaScript adapter](replay.js).

### Replay format

The four bytes `FLR1` identify the flashlight model and recording format. One era-zero Omega Wire CompactBinary record follows with these fields in order. Tags, lengths and scalar values are canonical unsigned integers.

| Tag | Value |
| --- | --- |
| 0 | Absolute first step, starting at 1 |
| 1 | Zero-based index of the selected step in the window |
| 2 | Predecessor PC in bits 0–1 and pin in bit 2, zero when the window begins at step 1 |
| 3 | Blob of consecutive three-byte steps |

Each triple contains the contacts, firmware image and expected observation. The contacts byte stores the rear cell position in bits 0–1, front cell position in bits 2–3 and switch closed in bit 4. Positions are absent (0), seated (1) or reversed (2). Other bits must be zero. Each step supplies the complete inputs. Only computed registers pass from one step to the next.

A recording holds 1–4,096 steps and ends by step 4,294,967,295. The largest file is 12,307 bytes. Trailing bytes are invalid. When the first step exceeds 1, verification assumes the supplied predecessor registers. Earlier events cannot be recovered. The check establishes whether the inputs reproduce the recorded observations with the local model. It cannot establish authorship or detect changes that leave those observations identical.

## Print a fit prototype

Select **Housing** and click **Check fit** in Details. The axial section shows the two shells seated together and the maximum cell envelopes used in the calculation. Change the nominal cap clearance in micrometres. Try 250 and 400 to see why an apparently open gap on the drawing can leave too little room after printing. **Download 3MF** exports both pieces only when the model passes. Camera position, current cell orientation and playback history have no effect on the drawing or the print.

`make flashlight-diagnostics` also creates **build/flashlight.3mf** at the default 400 µm gap. To produce a different fit from the same build, run these commands at the repository root.

```sh
node samples/flashlight/print.mjs build/flashlight/browser/out/flashlight.wasm build/loose.3mf 550
python3 tests/flashlight_print.py build/loose.3mf 550
```

The final argument is the **radial** cap gap. Acceptable inputs are 0–600 µm in 50 µm steps. Only 350–600 pass the current clearance and wall checks. Rejected inputs leave an existing output file unchanged.

### Design assumptions

The [Omega housing model](housing.omg) defines a barrel with a through hole and a flat internal stop, plus a slip-on cap with a smaller through hole. The outer faces sit flat for printing. Flip the cap over to slide it onto the straight end of the barrel. Its inner face rests on the rim, giving 12 mm of overlap. The cap has no retention feature.

The [turning library](../../source/geometry/turning.omg) checks the radial profiles in integer micrometres. The design assumes two cylindrical envelopes up to Ø14.5 × 50.5 mm each, 4 mm total for contacts and up to 0.12 mm error on each printed surface. These are prototype inputs. Verify the actual parts and process separately. The 0.01 mm chord allowance covers the inward deviation from circular surfaces at 96 sides for these radii.

| Check | Nominal calculation in mm | Remaining at worst case | Required |
| --- | --- | --- | --- |
| Radial cell clearance | 7.80 − 7.25 | 0.42 | 0.10 |
| Axial clearance | 106 − 2 × 50.5 − 4 | 0.76 | 0.10 |
| Radial cap clearance | 10.60 − 10.20 | 0.15 | 0.10 |
| Thinnest radial wall | 12.80 − 10.60 | 1.95 | 1.60 |

The axial calculation assumes the cap seats flush. The model also checks both stop thicknesses and that the sleeve stays on the cylindrical part of the barrel. The [3MF writer](../../source/manufacturing/three-mf.js) revolves each profile separately and places the pieces upright with a 6 mm gap. The included checks use an 80 × 40 × 120 mm print envelope.

### Check a print

1. Open the 3MF in a slicer at 100% scale in millimetres. Verify two upright parts, barrel height 108.4 mm and cap height 14.4 mm. Check first-layer adhesion for the tall barrel and choose process settings for your machine.
2. Measure the actual barrel OD and cap ID at multiple heights and angles. Half the difference between the smallest ID and largest OD should leave at least 0.10 mm. Check the cap seats without forcing it.
3. Check the barrel bore with an inert gauge and measure the depth from the rim to the internal stop. Record the measured dimensions, chosen gap, material, orientation and print settings alongside the design revision. Investigate any mismatch with the assumed error budget.

This is an unpowered mechanical fit test. It omits fasteners, circuit mounts, switch access, insulation and thermal design. The separate 3D flashlight illustrates operation. Its cosmetic geometry is excluded from the manufacturing file.

## Program the controller

The [controller](controller.fab) has a two-bit program counter and one output register. Each powered edge executes the selected pair of bits, then advances modulo four. Slot zero occupies the two least significant bits. The image is a fixed input during execution. Under **Controller → Firmware**, **Load byte** accepts a local file of exactly one byte. A replacement inserts an open-switch edge and then restores the prior switch position. An invalid length leaves the running image and history intact.

| Bits | Instruction | Output pin |
| --- | --- | --- |
| 00 | Hold | Unchanged |
| 01 | Set | High |
| 10 | Clear | Low |
| 11 | Toggle | Inverted |

For example, `printf '\041' > blink.bin` writes the built-in blink image (0x21). In execution order this sets, holds, clears and holds the pin. The model uses an abstract clock. Playback speed carries no electrical meaning.

## What runs where

The [Omega adapter](device.omg) evaluates the [series contacts](../../source/electrical/contacts.omg). Each cell holder has ideal reverse-polarity protection. Either an absent cell, a reversed cell or an open switch removes power. At that edge the LED goes dark and both controller registers clear. The next powered edge executes slot zero. A switch or cell action takes one edge.

The diagnostic page calls Omega's freestanding Wasm build with the retained PC and pin, two cell positions, switch state and image. It feeds the resulting power flag into Fabrica's independent circuit-to-Wasm module. It compares the PC, pin, LED and reset before committing an observation. Both modules run locally. The browser presents the same Omega software renderer through Wasm. Each ray yields a part ID and RGB from the same visible surface. The diagnostic panels, input history and scheduling still use JavaScript. The native window and default Wasm preview run independently of these panels.

The adapter accepts previous state 0–7, rear and front cell codes 0–2 (absent, seated, reversed), switch 0–1 and image 0–255. Its result packs PC in bits 0–1, then pin, LED, power, missing cell, reversed cell and reset. The error result 256 is outside the valid range. Only the low three bits carry over. The `capture` export returns the same observation in the low byte and the sampled action above it (0–3 for the opcode, 4 for reset). Rejection returns the maximum `u32`. The verifier derives this evidence from the model on every replay.

The cutaway and schematic illustrate this specific assembly. Dimensions, fit, cell chemistry, regulator behavior, current limiting, optical output and thermal behavior remain unverified. Only the dimensioned barrel and cap in **Housing fit** are available for printing. See [physical design](../../wiki/design/physical_design.md) for those requirements.

## Check agreement

- `make test-flashlight` compares the native and interpreted component catalogs and runs the [power-loss scenario](verify.omg) natively, from source and from saved Psi. It compares replays across native and Wasm builds, checks 36,864 transitions against independent instruction semantics and compares a reference trace with Wasm. Python 3 independently verifies the printed mesh dimensions, edge pairing, winding, volume and placement. When available, lib3mf also reopens the package in strict mode.
- `make test-catalog-psi` compares the saved Psi catalog writer's stdout with native output. Set `OMEGA_HOST_PACKAGE_LOCK` to the absolute path of the host's reviewed Linux package lock and `OMEGA_HOST_PACKAGE_LOCK_BLAKE3` to its approved digest. See [console bindings](../../wiki/design/scripting.md#console-bindings-for-saved-programs).
- `make test-host OMEGA_REPO=/path/to/Omega` includes the same saved verifier in the [native Psi host](../../wiki/design/scripting.md#run-the-native-host). That interpreter currently needs a format 329 producer. The other tests can use a newer matching CLI and reader.
- `make compare-rtl` includes the controller's SystemVerilog differential test.
- After building the diagnostic page, run `node tests/flashlight.cjs build/flashlight-diagnostics.html` and `node tests/flashlight-replay.cjs build/flashlight-diagnostics.html` with Playwright and Chromium installed. Set `CHROMIUM` to use a system browser.
