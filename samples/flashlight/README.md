# Programmable flashlight

Run `make flashlight-preview` at the repository root with Omega, Make and Node.js installed. Open **build/flashlight.html** offline. The file contains both WebAssembly modules, a software renderer and the exact project sources shown by **Source**.

## Follow a power loss

1. The first edge has already run. The switch is closed and both AA cells are seated. The controller just set the output pin. Click the side switch to cut power and click it again to start at slot zero.
2. Choose **Run**. Watch the highlighted instruction and the LED. Under **Rear**, select **Removed** while the light is on. The next observation shows reset asserted, PC zero and pin low.
3. Choose **Reversed**. The protected holder still blocks power. Select **Schematic** to inspect the contacts. Select **Seated** to restart the program.
4. Pause and drag the timeline to inspect earlier inputs and outputs. Stepping forward follows recorded edges and then continues execution. Changing a control in the past replaces the later history. The preview keeps the last 4,096 observations in memory.
5. Switch back to **3D**, drag to orbit and scroll to zoom. Try **X-ray** and **Explode**. These change the camera or displayed surfaces only. Click a component or use **Inspect** to see its state. Clicking the physical switch also operates it.

## Program the controller

The [controller](controller.fab) has a two-bit program counter and one output register. Each powered edge executes the selected pair of bits, then advances modulo four. Slot zero occupies the two least significant bits. The image is a fixed input during execution. **Load byte** accepts a local file of exactly one byte. A replacement inserts an open-switch edge and then restores the prior switch position. An invalid length leaves the running image and history intact.

| Bits | Instruction | Output pin |
| --- | --- | --- |
| 00 | Hold | Unchanged |
| 01 | Set | High |
| 10 | Clear | Low |
| 11 | Toggle | Inverted |

For example, `printf '\041' > blink.bin` writes the built-in blink image (0x21). In execution order this sets, holds, clears and holds the pin. The model uses an abstract clock. Playback speed carries no electrical meaning.

## What runs where

The [Omega adapter](device.omg) evaluates the [series contacts](../../source/electrical/contacts.omg). Each cell holder has ideal reverse-polarity protection. Either an absent cell, a reversed cell or an open switch removes power. At that edge the LED goes dark and both controller registers clear. The next powered edge executes slot zero. A switch or cell action takes one edge.

The browser calls Omega's freestanding Wasm build with the retained PC and pin, two cell positions, switch state and image. It feeds the resulting power flag into Fabrica's independent circuit-to-Wasm module. It compares the PC, pin, LED and reset before committing an observation. Both modules run locally. The browser owns presentation, input history and scheduling.

The adapter accepts previous state 0–7, rear and front cell codes 0–2 (absent, seated, reversed), switch 0–1 and image 0–255. Its result packs PC in bits 0–1, then pin, LED, power, missing cell, reversed cell and reset. The error result 256 is outside the valid range. Only the low three bits carry over.

The cutaway and schematic illustrate this specific assembly. Dimensions, fit, cell chemistry, regulator behavior, current limiting, optical output and thermal behavior remain unverified. This example cannot establish safe wiring or produce printable parts. See [physical design](../../wiki/design/physical_design.md) for those requirements.

## Check agreement

- `make test-flashlight` runs the [power-loss scenario](verify.omg) natively, from source and from saved Psi. It checks 36,864 transitions against independent instruction semantics and compares a reference trace with Wasm.
- `make test-host OMEGA_REPO=/path/to/Omega` includes the same saved verifier in the [native Psi host](../../wiki/design/scripting.md#run-the-native-host). That interpreter currently needs a format 329 producer. The other tests can use a newer matching CLI and reader.
- `make compare-rtl` includes the controller's SystemVerilog differential test.
- After building the preview, run `node tests/flashlight.cjs build/flashlight.html` with Playwright and Chromium installed. Set `CHROMIUM` to use a system browser.
