# Repository architecture

[Home](../../README.md) · [Architectural precedents](precedents.md) · [Cartridge boot sample](../../samples/cartridge_boot/README.md)

The [physical project architecture](projects.md) extends this digital foundation to complete devices. Two decisions have different owners. **Which machine did we build?** The board author chooses parts, clocks, wiring and external ports. **How are we running it?** A session selects media, an executor, input sources, observations and presentation.

For example, the cartridge defines bus timing. A host provider opens a file and supplies its bytes. A slow disk can delay the start of a session, but it cannot add a simulated wait state.

## Implemented packages

The [project package](../../source/platform/projects/) resolves paths and tracks imports. The [CLI reader](../../source/distribution/cli/reader.omg) supplies file contents. The [source compiler](../../source/compiler/source-to-circuit/) receives a complete in-memory file table, checks file-local aliases and expands instances. The [circuit package](../../source/circuit/) currently keeps the IR, verification, scheduling and artifact codec together. [Code generators](../../source/compiler/) lower the checked IR to Omega, WebAssembly and SystemVerilog. The [simulation package](../../source/simulation/) owns register updates and in-memory checkpoints. The [session package](../../source/platform/session/) owns the timed drive log and replay. The [trace package](../../source/platform/trace/) defines numbered Omega Wire records for the recording and its optional evaluator. The [CLI](../../source/distribution/cli/) binds operating system services and streams those records. The [browser viewer](../../source/distribution/viewer/) draws observations and runs the generated WebAssembly module.

The [geometry package](../../source/geometry/) checks revolved parts with a stepped bore. The flashlight's [housing model](../../samples/flashlight/housing.omg) combines parts and checks fit in micrometres. Its browser and headless callers use the same compiled Omega measurements. The [3MF writer](../../source/manufacturing/three-mf.js) converts closed radial profiles in millimetres into placed meshes.

The [electrical package](../../source/electrical/) models ideal protected series contacts. The [flashlight](../../samples/flashlight/README.md) connects it to generated controller code. The [scenario host](../../source/platform/scenario-host/) runs bounded Psi verifiers without browser dependencies.

The tree below describes the longer-term split as physical design, script hosting and desktop views grow.

## Proposed tree

These directories describe where code will live as capabilities arrive. Begin with ordinary Omega packages in one process. Each package owns its build plan and tests. Split deployment when an actual consumer needs isolation or remote access.

```text
Fabrica/
  source/
    design/               Device identities, assembly and source provenance
    geometry/             Units, solids, constraints, tessellation and measurement
    electrical/           Terminals, materials, nets and power models
    manufacturing/        Process checks and interchange writers
    rendering/            Software drawing, 3D scenes, picking and sections
    circuit/
      semantics/          Values, nets, clocks, storage and legal transitions
      artifact/           Wire schema, publication, loading and inspection
      verification/       Invariants every consumer can check
    compiler/
      source-to-circuit/  Parse, resolve, type, elaborate, check and publish
      circuit-to-omega/   Generate an evaluator for compiled simulation
      circuit-to-wasm/    Browser evaluator from checked digital logic
      circuit-to-rtl/     Export a supported SystemVerilog subset
    simulation/
      contracts/          Stimuli, observations, checkpoints and stop reasons
      kernel/             Simulated time and reference transitions
      planning/           Storage layout, evaluation order and probe tables
      execution/          Reference and compiled execution adapters
      observation/        Traces and checkpoint capture
    platform/
      contracts/          Commands, events and queries for clients
      projects/           Source, dependency locks, profiles and layouts
      scripting/          Omega host bindings and scenario commands
      session/            Live runs, replay, session lifetime and input history
      providers/          Host files, input, audio, display and pacing
      debugging/          Breakpoints, stepping and trace navigation
      libraries/          Reusable schematic, waveform and instrument views
    distribution/
      desktop/            Stock workbench, panels, docking, themes and shortcuts
      cli/                Build, inspect, run and compare
      headless/           Automated runs and conformance tests
  library/                Reusable mechanical, electrical and digital parts
  systems/                Complete hardware projects and device tests
  samples/                Small examples such as cartridge_boot/
  tests/                  Cross-package contracts and end-to-end fixtures
  tools/                  Layout checks, conformance runner and trace comparison
  wiki/                   Architecture and design
```

The two libraries serve different readers. A register file in `library/` participates in the simulated clock. A waveform view in `source/platform/libraries/` runs on the host and can open a saved trace without instantiating a circuit.

## Dependency rules

An arrow means the consumer may import the named definitions. An application build can select providers without exposing their implementations to every client.

| Consumer | Allowed dependencies inside Fabrica |
| --- | --- |
| Design and assembly | Units, immutable geometry, electrical and circuit interfaces, part definitions |
| Manufacturing | Checked revision, geometry and connectivity, process definitions |
| Rendering | Derived scenes, view state and immutable inspection data |
| Script host | Public Omega compiler and interpreter APIs, shared interfaces and session commands |
| Circuit semantics | Self-contained value and hardware definitions |
| Artifact and verification | Circuit definitions. Loading calls verification on decoded data |
| Source compiler | Its own stages, circuit definitions, verification and publication |
| Code generators | Checked circuit definitions, target admission and relevant execution contracts |
| Simulation contracts | Device, electrical and circuit definitions |
| Kernel, planners and executors | Checked models and simulation contracts. A compiled adapter can bind an evaluator through its contract |
| Platform contracts | Public circuit and simulation definitions |
| Platform packages | Their contracts, sibling libraries and explicit build, load or execution interfaces |
| Distribution | Public platform packages and contracts. Build plans select concrete providers |
| Hardware projects | Hardware libraries, project content and declared external interfaces |

The architecture checker should examine package dependencies, imports and selected providers. Its negative fixtures should include a kernel importing the desktop, a contract importing its provider, and an executor reading a compiler syntax tree. The headless build must exclude windowing and drawing dependencies. An import check alone cannot prove that simulation is deterministic. Exercise that property with [behavioral tests](../design/simulation.md#conformance).

## Follow a request through the system

1. **Build.** The project layer resolves source inputs. The compiler produces a checked circuit and origin map. Diagnostics identify the owning stage and source location.
2. **Open.** The session obtains the checked circuit in memory or through the verified file loader. It binds requested media and asks an executor to admit the circuit.
3. **Run.** The session queues timed input. The kernel advances simulated time. The executor publishes observations at defined sampling points.
4. **Present.** A client reads an observation. The host may repeat or skip a paint without stepping the machine.
5. **Diagnose.** A failed load returns a reason to the caller. A run failure also carries the last completed edge and relevant signal or device identity when available.

An entry point should show the decisions at its level. Keep authority checks, cleanup and rollback visible to the reader. Keep private records, migrations and tests with their owners.

## Replacement tests

- Add a second board without changing a compiler, executor or stock panel.
- Add a second frontend without changing the clock, guest input rules or trace format.
- Add a second executor without editing the board or duplicating session policy.

These checks govern the design even while the first implementation fits in a handful of packages.
