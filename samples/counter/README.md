# Run a counter scenario in Omega and WebAssembly

[Home](../../README.md) · [Script hosting plan](../../wiki/design/scripting.md) · [Circuit](counter.fab) · [Scenario](scenario/scenario.omg)

The counter increments on every rising edge and wraps from 15 to 0. An ordinary Omega machine observes the completed count and requests **one** synchronous reset. The host owns the clock and disarms the request after applying it.

On Linux x86-64, use the Omega and Make setup in the [installation instructions](../../README.md#run-the-samples), plus Node.js. Run from the repository root.

```sh
make counter-preview
```

Open **build/counter.html** in a browser. All code runs locally. Select a threshold to recompute the trace. Use the arrow buttons to step, drag the slider to seek, or select a bar to inspect an edge. Play advances through the computed history.

| Edge with the default threshold of 8 | Before | After | Cause |
| --- | ---: | ---: | --- |
| 7 | 7 | 8 | Increment |
| 8 | 8 | 0 | Script requests reset |
| 9 | 0 | 1 | Reset released |
| 17 | 8 | 9 | Script already disarmed |
| 24 | 15 | 0 | Natural wrap |

Select **Off** to see a wrap on edge 15. Set the threshold to 15 and the same register values now come from a reset. Inspect the reset signal to tell the two runs apart.

## Where the script connects

The [interface package](interface/scenario.omg) defines one operation, `Scenario::request_reset`. Before each edge the host sends an `Observation` with the count and armed flag, plus `Settings` with the selected threshold. The provider returns a `Command` containing the reset level. It has no service permissions or reference to the circuit.

The [verifier build](scenario/verify_build.omg) and [browser build](scenario/scenario_build.omg) each select [ResetAtThreshold](scenario/scenario.omg) with `Build::select_provider`. Neither consumer imports the concrete script. The [Disabled provider](scenario/disabled.omg) implements the same interface and never requests a reset. The binding test swaps providers at build time while keeping the consumers unchanged.

Run `make counter-component` to [export the provider](scenario/component_build.omg) alone. Inspect `build/counter/component.psi` with [these commands](../../wiki/design/scripting.md#export-the-scripts). Run `make test-counter` to compare it with `build/counter/disabled-component.psi`, which exports `Disabled` against the same interface. The separate `build/counter/disabled.psi` includes the verifier and has a program entry.

## What executes

The build stages source files under `build/counter/` so the generated evaluator stays out of version control. Edit [scenario.omg](scenario/scenario.omg) or [counter.fab](counter.fab), then rebuild.

| Browser module | Producer | Role |
| --- | --- | --- |
| `scenario.wasm` | Omega, targeting `wasm32_freestanding` | [Adapter](scenario/browser.omg) passes a typed observation to the scenario. It returns reset low or high. |
| `probe.wasm` | Fabrica emits Omega, then Omega targets `wasm32_freestanding` | [Probe](scenario/probe.omg) reads a named signal by index on either side of the edge. |
| `direct.wasm` | Fabrica emits Wasm directly | A second evaluator retains state across edges and checks every signal against the probe. |

The browser modules have no host imports. The adapters reserve 255 for an invalid request. The probe can reconstruct a step from the previous count because this circuit contains exactly one register and no RAM. Its adapter assumes the six signals and their current declaration order. Larger machines need a persistent instance or an explicit checkpoint.

The script runs as compiled Wasm in the browser. The CLI and the [native scenario host](../../wiki/design/scripting.md#run-the-native-host) can run the same saved Psi verifier. The saved verifier contains the simulation and the selected provider. The native host starts the entire verifier once. Calling an independently loaded Psi component per edge remains [planned work](../../wiki/design/scripting.md#delivery-order).

## Verify the preview

```sh
make test-counter
CHROMIUM=/usr/bin/chromium node tests/counter.cjs build/counter.html
```

The second command needs Playwright and Chromium. The [Omega verifier](scenario/verify.omg) runs the default 32 edges with persistent evaluator state as a native executable, as interpreted source and as saved Psi. It uses no external services. The [Wasm test](../../tests/counter.mjs) checks all threshold settings, out-of-range inputs and both phases of all six signals against traces from the reference CLI. The [browser test](../../tests/counter.cjs) exercises offline interaction and narrow layouts.

The [binding test](../../tests/counter-binding.mjs) verifies that the alternate provider changes the Wasm result at count 8 and that the compiler rejects a different return type with identical fields. Run [the native host tests](../../wiki/design/scripting.md#run-the-native-host) to check the alternate saved program. Its verifier must trap because the expected reset never happened.
