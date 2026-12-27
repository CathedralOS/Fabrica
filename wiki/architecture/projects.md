# Projects and physical machines

[Home](../../README.md) · [Package ownership](repository_layout.md) · [Workbench](../design/workbench.md) · [Scripting](../design/scripting.md) · [Physical design](../design/physical_design.md)

An author describes a machine in Omega. A person can open the assembled result, operate it, see what happened and follow the evidence back to the source. An agent can build and inspect the same machine without opening a window.

**Status.** Today the [digital pipeline](../design/artifact.md) runs checked circuits, including a [handheld board](../../samples/thumb/README.md). This document sets the direction for the larger system. The [flashlight](../../samples/flashlight/README.md) combines an ideal supply, programmable circuit and browser 3D view. The [native host](../design/scripting.md#run-the-native-host) can run saved verifier programs under a budget. General physical modeling, native spatial views and dynamic script bindings remain in development.

## What belongs in a project

Use an ordinary version-controlled Omega project. Each build root has a specific job. For example, a handheld could grow into this structure.

```text
handheld/
  build.omg                  Select design packages, profiles and tests
  source/
    device.omg               Construct the complete design
    mechanical/              Shell, buttons, contacts and constraints
    electronics/             Power tree, board placement, traces and nets
    digital/                 Processor, memory, clocks and display logic
    assembly/                Instances, mounts, sockets and motion
  firmware/
    build.omg                Build an image for the device's processor
  cartridges/demo/
    build.omg                Build removable media independently
  scenarios/                 Power on, press a key, remove a battery
  tests/                     Expected geometry, behavior and observations
  assets/                    Referenced inputs with units and provenance
```

Omega Build resolves dependencies, selects products and accounts for permissions. The resulting design program calls ordinary model libraries to construct a device. A project can import a checked circuit or use the existing `.fab` frontend. Both routes enter the same verification step. A type checker cannot prove a housing fits a particular cell.

A host can run the design program through Psi during development or compile trusted, expensive generation work natively. Evaluation ends before device time starts. Record the source revision, selected parameters, dependency identities, generator inputs, target profiles and media identities needed to reproduce the result. Record the origin of generated instances, including the call site and repeat index. Two screws made by one loop must remain separately selectable.

## What the build produces

```mermaid
flowchart TD
    S[Omega packages and assets] --> E[Evaluate design]
    E --> A[Assembly and origin map]
    A --> G[Solids and constraints]
    A --> N[Terminals and nets]
    A --> D[Checked digital circuits]
    F[Firmware build] --> M[ROM or flash image]
    G --> V[Scene and sections]
    G --> X[Manufacturing checks and exports]
    N --> X
    G --> P[Prepared simulation]
    N --> P
    D --> P
    M --> P
    P --> O[Session observations and history]
    O --> I[Shared inspection services]
    A --> I
    I --> V
    I --> H[Headless tools and tests]
```

| Representation | What it owns | Example check |
| --- | --- | --- |
| Design and assembly | Part definitions, instance identities, transforms, constraints and links between domains | The switch actuator and its contact pair belong to the same instance |
| Geometry | Dimensioned solids, topology, coordinate frames, tolerances and material assignments | Battery contacts meet at the allowed compression |
| Electrical | Terminals, nets, sources, loads and model parameters | Voltage and direction agree at a digital input |
| Digital | Clocks, state, widths, ports and edge semantics | The schedule contains no combinational cycle |
| Prepared simulation | Chosen models, event ordering, state layout and solver policies | Each write has an owner and the requested executor supports it |
| Scene | Derived meshes, selection identities, appearance and annotations | A picked face resolves to an instance in this revision |

Link representations by checked identities. One part can have several solids, terminals, signals and firmware locations. A display label, memory address or position in an array cannot carry identity across builds. Reconcile selections only when the correspondence is known. Keep the old revision visible and labeled if the next build fails.

A distributable device can contain checked design artifacts, media and explicitly declared behaviors. A viewer can inspect it without the authoring source. Loading descriptions never runs code. Check each executable artifact and its requested services before starting it. Keep read-only playback available when execution is unavailable. Use Omega Wire CompactBinary for structured Fabrica records, the checked circuit codec for circuits and the relevant external standards for interchange.

## Who runs the code

| Code | Executor | When |
| --- | --- | --- |
| Project and library Build files | Omega Build | Resolve a product |
| Design generators | Psi or native Omega | Produce a revision |
| Device firmware | Modeled processor | Fetch from the programmed memory after reset |
| Scenarios and behavioral components | Embedded Psi with typed host bindings | At declared events |
| Solvers, kernels and prepared evaluators | Native libraries or specialized executors | Between observation points |
| Inspection and rendering | Headless client, native desktop or web client | At the reader's pace |

A firmware build may run before a session and program an image into a socket. The power switch still controls when the processor can execute. The current [Thumb generator](../../samples/thumb/program.omg) packages hand-encoded instructions. Compiling arbitrary Omega game code for that device requires a matching ISA backend, bare-metal ABI, startup code, memory layout and image packer. Accept existing compatible images independently.

## Delivery and replacement

1. Script a counter reset and reproduce the exact trace headlessly. Exercise [typed hosting](../design/scripting.md) and compare browser execution with native and Psi.
2. Assemble a [programmable flashlight](../design/physical_design.md#first-device). Trace an actual contact through the circuit to visible light. Print the enclosure and check its fit.
3. Apply those same libraries to the handheld. Follow a button press through its contacts, keypad register, processor instruction, video write and displayed pixel. Keep improving the processor, display, memory, timing, audio and firmware coverage.
4. Validate fabrication outputs against a specific process. Add more detailed electrical, mechanical or thermal models where measurements justify them.

A frontend, evaluator or component can be replaced when an independent consumer can still open the artifact and reproduce its promised observations. Keep the reference simulator and regression traces as witnesses. Remove obsolete paths once their callers and evidence have moved. Hardware-specific behavior belongs in project libraries.
