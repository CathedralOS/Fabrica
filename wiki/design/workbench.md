# Sessions and the workbench

[Home](../../README.md) · [Repository architecture](../architecture/repository_layout.md) · [Simulation](simulation.md)

A session owns one running instance of a checked circuit. The CLI, desktop and test runner use the same operations. Multiple views can observe the same instance. Running two revisions side by side requires two instances.

The current [browser workbench](../../source/distribution/viewer/) can inspect traces, rerun a compiled circuit with different inputs or media and [run it continuously](../../source/distribution/viewer/README.md#live-mode) with interactive controls. The [CLI](trace.md) builds those files. The [flashlight](../../samples/flashlight/README.md) also links a sample-specific software-rendered assembly and schematic to the same time cursor. A general spatial viewer and the full session interface remain design goals.

## Component inspection

The [native panel](../../source/distribution/desktop/panel.omg) draws a parent-first outline and the selected component’s properties on an [Omega pixel surface](../../source/viewport/surface.omg). It accepts components, property descriptors and a parallel slice of formatted values. It has no dependency on a window system, project, simulation or wire transport. The current layout fits a small catalog on one screen and uses a limited ASCII glyph set.

The [flashlight adapter](../../samples/flashlight/inspector.omg) resolves physical IDs to stable catalog IDs. A logic-only selection has no mesh. The adapter reads existing observations and interprets commands. Picking a row never activates its physical control. The [window host](../../samples/flashlight/desktop.omg) forwards input and presents a single buffer containing the scene, controls and panel.

The separate [diagnostic browser inspector](../../source/distribution/inspector/) shares selection between a searchable Outliner, a Details panel, the 3D viewport and scoped schematics. The [shared Omega inventory](../../samples/flashlight/inventory/inventory.omg) supplies the component tree and read-only property descriptions. Its [viewer adapter](../../samples/flashlight/components.js) supplies icons, display formatting and commands for each kind. The generic controls display observations. Each property that accepts changes names an explicit command. The device host dispatches that command and publishes the next observation. View navigation alone issues no device commands.

A project can define diagrams at several levels. A top-level diagram shows component boundaries and the signals crossing them. Opening a child reveals its local circuitry. Signal direction and identity must survive the transition between sheets. A processor package can supply its own diagram, with different placements of that processor bound to distinct instance paths and state. Keep navigation history, camera pose and per-sheet layout outside the simulated state.

The [component index](../../source/distribution/inspector/components.js) checks the hierarchy before the first frame. Each placed component has a unique ID. A block belongs on the sheet of its nearest enclosing diagram. Port names are local to one instance and each port refers to a net on its parent sheet. The [two-buffer test](../../tests/inspector.cjs) places the same chip twice, reads opposite values from identically named pins and follows each output back to a different net. The test supplies observations directly to isolate navigation from simulation.

The [flashlight sheets](../../samples/flashlight/schematics.js) show the assembly, protected supply and controller at the same time cursor. The sample declares the block positions and signal routes explicitly. It does not infer a schematic from drawing geometry. Selecting an instance in the Outliner reveals its own sheet or the closest enclosing one. A block click selects it in place. A port selects its instance in the enclosing diagram and highlights each route sharing the same net ID. Separate instances may have identical port labels and different net IDs. A physical switch click is an actuation, while selecting its schematic symbol only inspects it.

## Component catalog

The [inspection package](../../source/platform/inspection/catalog.omg) accepts a parent-first slice of components. Every placement has a stable ID. The first placement has no parent and every subsequent parent ID must already exist. Two instances can share a label and a kind. Reordering siblings changes their presentation order while preserving references by ID.

The catalog starts with the four ASCII bytes `FIC1` (components only) or `FIC2` (components and properties), followed by an Omega Wire CompactBinary unsigned component count. Each component is a length-prefixed era-zero CompactBinary message. The four blob fields occur once each, in order.

| Field | Meaning |
| --- | --- |
| 0 | Unique instance ID |
| 1 | Parent instance ID, empty only for the root |
| 2 | Component kind used to choose the presentation |
| 3 | Display label |

Each field contains up to 96 UTF-8 bytes, without NUL. Only the root parent may be empty. An oversized name fails encoding. The project chooses the output capacity and publishes only a nonzero returned prefix. The [browser and Node reader](../../source/distribution/inspector/catalog.js) checks records, references and complete consumption before exposing a frozen inventory. The component-only reader accepts both versions and validates the entire file.

### Read-only properties

After the component records, `FIC2` includes an unsigned property count, even for zero properties. Each property is a length-prefixed era-zero CompactBinary message with all six fields in order.

| Field | Meaning |
| --- | --- |
| 0 | Owner component ID |
| 1 | Property key, unique within this component |
| 2 | Group label in Details |
| 3 | Display label |
| 4 | Unsigned 32-bit selector understood by this project |
| 5 | Unsigned reading width from 1 through 31 bits |

Fields 0 through 3 are nonempty text blobs under the same limits as the component fields. The remaining fields are unsigned integers. A selector is scoped to a project evaluator and its matching catalog. Reading grants no command authority. Bind actions separately. Component IDs and property keys identify fields across observations. Labels can repeat.

The [shared reader](../../source/distribution/inspector/properties.js) queries each distinct selector once per observation and checks each binding's width, including aliases. The current Wasm interface reserves negative signed results for errors. A failed reading rejects the whole observation. The [flashlight](../../samples/flashlight/readings/reading.omg) reads the edge result and inputs without advancing the device. Its controller and register views share selectors. Replay holds the original immutable values so that inspecting an earlier step never executes a query against a newer state.

The workbench supplies default grouped numeric fields and accepts presentation overrides such as named instructions and command-backed choices. The host still provides circuit routes and layout. The catalog does not yet carry unit conversions, arbitrary structured values, edits or command bindings.

### Source links

The Details view can pass a property's original catalog descriptor to a source viewer. This works for a value displayed in multiple panels and for a label next to an editable control. A project resolves the owner and key independently of the selected component, visible label and current reading. Following a link pauses the flashlight and leaves the selected edge intact. A headless lookup has no effect on simulation.

The [flashlight example](../../samples/flashlight/README.md#find-the-source-of-a-reading) combines compiler [signal origins](components.md#signal-origins) with project-specific links to Omega query code. A signal declaration describes a circuit node. A reader shows how an observation is presented. Neither establishes which input caused a particular change. The [source viewer](../../source/distribution/inspector/sources.js) displays bundled text and needs no filesystem access.

## Running to a breakpoint

The [Omega session](../../source/platform/session/breakpoint.omg) accepts a checked signal index, phase, condition and additional edge limit. It returns `MATCH` after committing the matching edge or `LIMIT` after consuming the budget. An error leaves the session state unchanged. Resuming from a completed edge keeps its two observations available for the next transition test.

The [CLI](trace.md#stop-at-a-signal) uses this operation for bounded captures. The [viewer](../../source/distribution/viewer/README.md#signal-breakpoints) checks the same conditions against recorded samples or the WebAssembly evaluator. A live batch ends immediately on a match so RAM, registers and the final displayed sample agree.

## Saving recent activity

The [viewer](../../source/distribution/viewer/README.md#saving-a-recording) and [CLI](trace.md#save-a-segment) write the same Omega Wire records. The live viewer keeps a bounded history. When discarding a prefix it applies every discarded write to a RAM image and retains the last discarded edge. That context keeps the display, RAM inspector and transition searches accurate at the start of the saved interval. The CLI constructs the same context by simulating from reset.

The [Fast clock](../../source/distribution/viewer/README.md#fast-clock) runs WebAssembly for up to 65,536 edges per redraw. It checks the elapsed time after every batch of up to 512 edges and yields after about 12 ms of simulation. Breakpoints are checked on each edge.

When the input levels stay fixed, the viewer calls [`stepHeld()`](trace.md#running-the-same-circuit-offline) and uses the preceding post-edge sample as the new pre-edge sample. After a change, the viewer calls `step()` and saves the new pre-edge values separately. Neither operation changes the samples already shown in the recording.

The post-edge buffer has 4,610 slots. This covers 4,096 retained edges, their predecessor, the sample supplying the predecessor’s pre-edge values and an incoming batch of 512. Before reusing slots, the viewer applies evicted writes and pixel strobes to the RAM and display snapshots. The inspector saves the last write address, value and edge for each bank. Redraws index only the final retained window and keep their own copy of displayed values so a long run cannot overwrite the comparison state.

For a [long run](trace.md#record-part-of-a-long-run) with a known end, the CLI seeks straight to the start of the requested history. For a breakpoint, the [session](../../source/platform/session/window.omg) searches in blocks of at least 256 edges and at least as long as the requested history. It keeps the states at the starts of the current and previous blocks. A match on the very first edge of a block can therefore recover all requested earlier samples. Replay from the nearest applicable state covers less than one block before recording starts. Memory use stays independent of the run length.

During an interval the simulator works on a private copy of the machine. It scans the input log on entry and whenever a drive is due. That scan applies simultaneous drives in insertion order and finds the next scheduled edge. Only a successful interval publishes its final state.

A circuit trace describes observations. Opening a trace always switches to playback. Restoring an executable session also requires trusted code, media and a compatible machine state.

The [flashlight replay](../../samples/flashlight/README.md#save-and-verify-a-replay) stores a checkpoint, physical inputs, image bytes and expected observations for the retained interval. The receiving application supplies its own device model. The browser recomputes every step under both Wasm implementations before publishing any restored state. The native Omega verifier runs the same device adapter headlessly. Changing a physical input after restoration forks at the saved step. The recording carries no executable modules.

## Session operations

The following names describe responsibilities. They do not commit the project to a particular transport or API spelling.

| Operation | Effect |
| --- | --- |
| Build | Resolve project dependencies and produce a checked circuit, diagnostics and an origin map. |
| Open circuit | Verify an artifact or accept a checked build result. Confirm executor support before replacing the current session. |
| Bind media | Attach identified byte contents to a declared socket. Check size and device constraints. |
| Power on | Initialize the circuit and begin a run record. A missing required cartridge is a binding failure. |
| Set input | Queue a pin change at a specified simulated time and record its order. |
| Step or run until | Advance to a completed edge, breakpoint or requested limit and return a stop reason. |
| Probe | Subscribe to specific signals, time intervals and sampling phases. |
| Capture or restore | Save or recover a consistent state and input position. |

A button press changes a modeled input. Rewiring a component produces a new circuit. Moving a symbol only edits the layout. The viewer should identify the revision being simulated when a newer edit fails to compile.

## Data ownership

The session retains the immutable circuit, executor, current state, bound media, timed input log, probe subscriptions and checkpoints. Commands carry small requests and results. Store waveform changes and images separately in bounded blocks so a client can request a visible time range or a completed frame.

The simulation publishes observations at defined boundaries. Readers hold immutable data for a documented lifetime. The window can skip intermediate redraws and present the last complete frame after a resize. A recorder must flag lost trace intervals. A viewer must never present a gap as an unchanged signal.

## Schematic and display

Keep the board, flattened schematic, internals, waveforms and register inspector linked by circuit identities. Show hierarchy only where the model supplies it. Expanding a behavioral processor block cannot reveal its transistor layout.

Use a spatial index for visible components and wires. Cache static geometry and labels, then draw live signal overlays from observations. At low zoom, summarize activity over a time interval. A selected probe exposes exact recorded transitions. Reserve desktop widgets for panels and controls so large netlists can use batched software drawing.

The [color LCD](../../samples/gba_lcd/README.md#run-the-color-board) samples the modeled video interface. The viewer converts the panel state into a pixel surface. An enable line held low from power-on leaves the image black while the bus analyzer can still show reads. Disabling updates later holds the last picture. The separate monochrome RAM view remains useful for inspecting storage directly.

## Debugging a pixel

Click a [raster pixel](trace.md#sampling-a-color-display) to find the most recent retained write. Inspect the color, position and enable pins at that time. A display snapshot preserves the picture but contains no per-pixel timestamps. If the write is outside the recording the viewer reports that limitation. For direct RAM output, [inspect the read](../../source/distribution/viewer/README.md#inspecting-ram) at the preceding edge and follow its address to the last enabled write before that read. For a monochrome RAM image, follow the stored word through the displayed edge, including any write on that edge. In both cases the inspector can open the write data signal just before the store. More complex display controllers require following the driver through intermediate logic. The origin map takes the reader from a signal to its definition. Finding which earlier write supplied a value requires recorded history or an instrumented replay. When evidence is missing, identify the interval and offer to replay it.

## Visibility and interaction

Human tools prioritize inspection and physical operation. Give authors and agents [ordinary source projects](../architecture/projects.md), headless checks and precise diagnostics. A general-purpose sketch editor, graphical rewiring, source round-tripping and a built-in text editor are outside the initial scope. Expose a small number of owner-selected parameters as typed overrides. Re-evaluate them as a new design revision. Keep the previous working session available on failure.

Use a single selection and time cursor across interchangeable views. Let someone arrange a 3D assembly, 2D schematic, PCB layers, logic, waveform, registers, memory, firmware and screen together. Layout and camera state are personal preferences. No fixed tab sequence should be necessary to follow a fault.

| Human action | Model response |
| --- | --- |
| Orbit, pan, zoom, switch perspective or orthographic projection | Change camera only |
| X-ray the enclosure, slice the assembly, isolate a net, explode parts | Change visibility and displayed transforms. Preserve physical contacts |
| Pick a contact or measure a clearance | Resolve instance, part, source declaration, dimensions and material |
| Insert a compatible cartridge or cell, press a button, flip a switch | Submit a timestamped session action and report acceptance or rejection |
| Follow a signal, current or instruction | Show the model used, units, clock domain, phase and contributing events |
| Pause, step or rewind | Inspect a consistent observation and identify missing evidence explicitly |

Implement the workbench in Omega, including controls, widgets, layout, navigation, picking and software rendering. A web host may load Wasm, forward platform events and present its output. Keep application logic in the shared Omega packages. Migrate the existing browser-only panels to those packages as the desktop gains them.

The [native flashlight](../../samples/flashlight/desktop.omg) uses Omega’s window service. A frame is an owned buffer of 32-bit pixels. The renderer evaluates the assembly once per ray and returns a visible part ID together with its color. The [shared Omega workbench](../../samples/flashlight/workbench.omg) samples the same scene for a click, applies camera and device commands, and draws the panels. The [Wasm entry](../../samples/flashlight/wasm.omg) converts native colors to RGBA. Its [host](../../source/distribution/desktop/wasm.html.in) reserves disjoint linear memory for an opaque session and a frame, forwards platform events and presents the pixels on redraw. It has no component catalog, device state or picking algorithm of its own. Derive level of detail from the available model. Mark conceptual chip diagrams, simplified electrical models and measured geometry distinctly. A camera change cannot change simulated time.

## Inspecting a failure

The [flashlight LED query](../../samples/flashlight/README.md#explain-the-led) follows the output pin across verified clock edges. Each query gives the sampled action and its incoming dependency. Each link in Details can reveal a component property or seek a recorded step. A power loss reports all blocking contacts. At a truncated history boundary the query reports the saved pin and stops. The native verifier retains the preceding write while scanning the recording and publishes an explanation only after checking every step.

If a powered handheld has a black screen, select a pixel and follow the last sample to the display enable, framebuffer write, executing instruction and firmware location. If no write exists, inspect reset and the power rail. Trace it through the regulator and switch to each cell. Display unavailable evidence rather than inventing a causal link. If a model lacks electrical detail, end the explanation at its documented boundary.

Each step must also be available as a query without rendering. Return revision, instance path, time, measurement or failure, and related source locations. For example, a clearance diagnostic names both overlapping parts, the measured overlap, the required gap and both construction sites. Let an agent render a requested section and compare it with the underlying measurements. See [physical design](physical_design.md) and [scripts](scripting.md).
