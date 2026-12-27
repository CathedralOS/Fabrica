# Embedding Omega scripts in a native Omega application

[Projects](../architecture/projects.md) · [Workbench](workbench.md) · [Owner ruling on reflection](https://github.com/CathedralOS/Omega/issues/29323)

Design proposal for Omega and Fabrica. Reviewed against [Omega b4d56741c69](https://github.com/CathedralOS/Omega/tree/b4d56741c69). Names in this note describe roles. This is not a new language specification.

## Decision

Ship typed hosting first. A native application should be able to load an independently compiled Psi component implementing a shared requirement without knowing the component's concrete implementation. An inspector should later be able to describe selected operations without acquiring permission to perform them.

Use ordinary Omega packages for the shared interface. Fabrica owns the scenario protocol and virtual clock. Omega owns compilation, admitted loading, binding, invocation, retained descriptions and conformance between native and interpreted implementations.

## Integration boundaries

Use the [Omega compiler](https://github.com/CathedralOS/Omega/tree/b4d56741c69/source/subsystems/compiler/facade) for in-memory compilation and diagnostics. Keep compiler and package resolution optional for artifact consumers. Build the reusable hosting API over the [Omega interpreter](https://github.com/CathedralOS/Omega/tree/b4d56741c69/source/subsystems/interpreter). Its public surface should let a native Omega host admit a program, instantiate it with explicitly granted services, resolve a typed entry, invoke it, resume it within a budget and close it. Scripts are ordinary checked Omega. Compiling them grants no device, filesystem, process or network access.

Prefer ordinary packages for design libraries. Use published components for independent installation and replacement, and native shared libraries for explicit external ABI integration. Reuse Omega package resolution and approval throughout. A script that needs a new language rule or an ambiguous interpretation goes into an Omega issue with an example, options and a request for an owner decision. Continue work that does not depend on the ruling.

A script may generate geometry at evaluation time, implement an event-driven peripheral, drive a test, query measurements or request a breakpoint. Persist accepted effects and explicit state at safe boundaries. An interactive console can evaluate a checked query against the same observation API. Host policy decides which actions it may request.

## The first application

The [counter scenario](../../samples/counter/README.md) now runs as native code, interpreted source and saved Psi, with an offline browser preview built using Omega’s WebAssembly backend. The [native host](../../source/platform/scenario-host/main.omg) also loads and executes the saved verifier through the Omega interpreter package. The verifier owns the simulation for the entire run. It and the browser adapter call the same [typed requirement](../../samples/counter/interface/scenario.omg). Build selects the provider for each target. This tests the interface and both consumers before we move provider selection into a running host.

### Export the scripts

Run these commands at the repository root. Only the Omega compiler and Make are needed. The packages contain the suppliers and their interface dependencies. They have no program entry, circuit or verifier.

```sh
make scenario-components
omega psi inspect --artifact build/counter/component.psi
omega psi inspect --artifact build/handheld-scenario/component.psi
```

| Build plan | Exported provider | Operation |
| --- | --- | --- |
| [Counter](../../samples/counter/scenario/component_build.omg) | `ResetAtThreshold` | `Scenario::request_reset` |
| [Handheld](../../samples/handheld/scenario/component_build.omg) | `InvertPicture` | `Scenario::react` |

Look for `entry=none` and a single `provider_export`. Each supplier and its verifier share one staged interface directory. A second local copy can have a different package identity even when its files are identical. The [regression test](../../tests/scenario-component.mjs) compares the exported requirement's package with the parameter and command types in both builds. It reads the CLI report only for testing.

[Omega checks each explicit export](https://github.com/CathedralOS/Omega/pull/29450) against its service schema when reading the component. Every method must resolve to one implementation from the named provider and match the declaring interface. A private implementation alone exposes no action.

The [native host](#run-the-native-host) can also inspect a supplier directly through [Omega’s inspection library](https://github.com/CathedralOS/Omega/tree/1b1c89440bb0/source/subsystems/compiler/psi/artifact/inspection). After building the host, try both counter scripts.

```sh
build/scenario-host --inspect < build/counter/component.psi
build/scenario-host --inspect < build/counter/disabled-component.psi
```

The two reports should show the same package-qualified requirement, application and action, with distinct providers named `ResetAtThreshold` and `Disabled`. Each `Scenario::request_reset` takes two parameters and returns a result. The handheld supplier also calls its interface `Scenario`, but its requirement belongs to another package and it offers `react`.

Inspection reads explicit provider exports in declaration order without creating a guest. A linked program can report `exports 0` even when its verifier uses a provider internally. Report text is for people. In particular, a matching action name and parameter count cannot establish type compatibility. Typed invocation and replacement still need the complete contract and an admitted adapter.

The running examples select providers at build time. Without `--inspect`, a supplier alone returns status 4 because it has no program entry. The alternate provider linked into a complete counter program runs and traps when the verifier expects a reset.

### From build-time selection to independent loading

Keep the interface in its own package. A replacement must satisfy the same requirement even if a new type has identical fields. Rebuild neither the adapter nor the circuit to execute an independently loaded script. Check the exported requirement and its authority before the first call, then pass the observation and settings as values. The simulation applies the command only after a normal return.

The current Psi loader runs a program entry. A supplier library exported with `Build::export_provider` has a provider table and can lack a selected machine entry. The interpreter's record launcher expects a bound callable. Binding needs to resolve the checked export through the admitted component description. Picking the first machine or matching a display name would bypass that contract.

The browser still publishes the checked Wasm adapter as an explicit foreign export. [Omega #29350](https://github.com/CathedralOS/Omega/issues/29350) tracks missing provider exports and the decision on their public names.

### Scenario protocol

The [handheld scenario](../../samples/handheld/README.md#run-the-button-scenario) uses a [closed requirement](../../samples/handheld/interface/scenario.omg) with one reaction. The host supplies the settled CPU instruction and button history, starting at power-on. The provider can wait one edge, request a press or release, or finish. It has no mutable reference to the simulator. The host accepts one ordered press and release before completion and limits the run to 536 edges.

The verifier selects its provider at build time and embeds the cartridge. Native and Psi runs use the generated circuit with persistent RAM. In the standalone page, the script uses Omega’s Wasm backend and the board uses Fabrica’s circuit emitter. The host checks action order before driving the circuit. The browser compares each observation against the reference trace and the action list against the engine input log. The log catches redundant drives even when every signal agrees. A rejected request points to the button declaration through the [signal origin map](components.md#signal-origins). This is the affected board input. A guest crash in the embedded Psi host reports a machine and block in the artifact.

The general interface can extend this bounded protocol with lifecycle operations and waits over longer intervals.

| Direction | Proposed operation | Meaning |
| --- | --- | --- |
| Host to script | Start | Supply a session-local set of inputs and observations allowed for this scenario. |
| Host to script | React | Supply a completed observation or the disposition of a prior command. Return a command, a wait request or completion. |
| Host to script | Finish | End a scenario at a completed call boundary under normal resource rules. |
| Script to host, optional | Log | Supply bounded diagnostic text, independently of permission to control the device. |

One shared closed requirement suffices. Start with a single reaction operation and a tagged event for startup if that simplifies the implementation. Input handles are issued and checked by the session. Names are for display and lookup. For the initial test, state may travel as an explicit small value between calls. More complex scripts can keep private instance state.

### Run the native host

Use a **Psi 330** producer with vocabulary 143. [Omega #29394](https://github.com/CathedralOS/Omega/pull/29394) added packed tables to the Omega interpreter. The reader validates any appended proof ledger before launch. The ledger carries proof candidates for the compiler and grants no execution authority. Rebuild older saved programs from source. Changing the format marker leaves their contents incompatible. Browser previews run Wasm and do not load Psi.

For a source build, use the release compiler from the same revision as the pinned interpreter. It includes [Omega #29443](https://github.com/CathedralOS/Omega/pull/29443), which fixes a regression that caused valid interpreter memory operations to fail proof checking.

On Linux x86-64, use a matching Omega installation and a local checkout of CathedralOS/Omega containing [1b1c89440bb0](https://github.com/CathedralOS/Omega/tree/1b1c89440bb0). The [build script](../../source/platform/scenario-host/build.sh) stages that revision's interpreter, inspection package and dependencies under `TMPDIR` because those packages live outside the installed SDK. It leaves the checkout untouched. Only the build needs the checkout.

```sh
make test-host OMEGA_REPO=/path/to/Omega
build/scenario-host < build/counter/verify/check.psi
build/scenario-host < build/handheld-scenario/verify/check.psi
echo $?
```

To build just the executable, use `make scenario-host OMEGA_REPO=/path/to/Omega`. Supply one complete saved Psi artifact on standard input, then close the stream. Both modes enforce a 1 MiB input limit. Use `--inspect` alone for a read-only report on standard output. Control bytes, backslashes and non-ASCII bytes in names appear as hex escapes. In execution mode the host passes the saved bytes, Linux x86-64 target, default load limits and execution budget to [Omega’s contained runner](https://github.com/CathedralOS/Omega/blob/1b1c89440bb0/source/subsystems/interpreter/contained.omg). The runner sizes decoding storage from the artifact and creates a fresh interpreter with no guest arguments or service providers. It releases the instance on the first event. Only a normal unit return succeeds.

The default provider passes the 32-edge check. The same verifier with the Disabled provider must trap when the expected reset is absent. The handheld verifier checks all 515 edges and traps if the provider requests release before pressing the button.

| Exit | Meaning |
| ---: | --- |
| 0 | Inspection succeeded or the verifier completed all checks. |
| 1 | Host storage unavailable. |
| 2 | Read failure, empty stream or more than 1 MiB. |
| 3 | Invalid artifact. |
| 4 | No entry for this target. |
| 5 | Interpreter refused the launch or synchronization. |
| 6 | Guest crashed. |
| 7 | Guest exhausted the configured work budget. |
| 8 | Interpreter operation unavailable. |
| 9 | Unexpected completion, request or other event. |
| 10 | Malformed execution. |
| 11 | Invalid host options. |
| 12 | Inspection exceeded the load work limit. |
| 13 | Could not finish writing the report. |

A successful execution is silent. Failures produce a single diagnostic on standard error. Invalid artifacts produce no report. Discard any partial report if an output error occurs. A crash reports its cause and, when an active frame exists, the Psi machine and block. To investigate the Disabled provider, inspect the same artifact with the matching Omega CLI.

```sh
build/scenario-host < build/counter/disabled.psi
omega psi inspect --artifact build/counter/disabled.psi | grep 'kind=Crash'
```

Find the terminator with the reported machine and block IDs. These IDs belong to one build and can change on recompilation. The runner copies them from the active frame before releasing the interpreter. The host cannot infer a source path or line number from these IDs.

Use `--psi-work-budget` to reproduce an execution limit. The default is 10,000,000 work units. The option accepts one positive decimal `u64` of up to 20 digits. Invalid options fail before the host reads standard input. The limit applies to the entire guest run. An exhausted budget reports the work used, units remaining, cost of the refused charge, schedule marker and operation or edge ID.

```sh
build/scenario-host --psi-work-budget 1 < build/flashlight/verify/check.psi
```

The [tests](../../source/platform/scenario-host/check/run.sh) compile additional guests after the host is built. The host must reject a Windows build with status 4 before execution. A Linux build of the same source must reach the trap and return status 6. A guest requesting process exit with status zero must produce status 5. The host has that authority and never passes it to a guest. Other tests exercise a deliberate trap, budget exhaustion, truncation and both sides of the input limit. Use trusted builds for this experiment. The work meter covers guest execution and places no deadline on reading the stream or loading the artifact.

### Example trace

1. The host snapshots the counter after edge 7. The script sees count 8 and requests reset high for edge 8.
2. The host validates ownership, phase, input width and permitted operation. It applies the change before edge 8. The next observation reports count 0.
3. The script requests reset low for edge 9. The host applies it and reports count 1.
4. Replay from the starting state with the accepted command log. Every before-edge and after-edge signal must agree. Repeat with different interpreter work budgets.

A work-budget pause does not advance hardware time, commit a command or release guest loans. A pending host request completes once. Distinguish accepted, applied and rejected commands. A failed script does not roll back a previously applied device change. Put limits on synchronous host work and the number of reactions allowed without advancing virtual time.

### What runs where

- The project host compiles source through the ordinary Omega Build and package path. It can also accept a saved Psi artifact without running Build. Treat build permissions and runtime grants separately.
- The embedded runtime checks the component and its requirements, binds the permitted host services and drives calls. Reuse the existing provider and entry machinery. No special meaning for a machine named run.
- The native simulator advances between events. Digital circuits, electrical models and geometry have their own prepared representations. Avoid a script call per gate or per clock.
- The viewer and CLI read the same immutable observations. A live device read that acknowledges an interrupt must be a separate authorized operation. A property panel must never perform it just to display a label or value.
- Guest firmware executes on the modeled CPU. Running a scenario under Psi does not stand in for executing a cartridge.

## What the specs already settle

| Question | Existing rule |
| --- | --- |
| Can a name select arbitrary code? | [Embedding](https://github.com/CathedralOS/Omega/blob/b4d56741c69/wiki/spec/build/embedding.md#imports-exports-and-provider-slots) requires exact retained entries and checked adapters. |
| Can a host acquire a known interface dynamically? | [Owned runtime providers](https://github.com/CathedralOS/Omega/blob/b4d56741c69/wiki/spec/build/component_publication.md#owned-runtime-providers) bind closed exports after admission. Provider custody keeps the installation alive. |
| Can a tool infer a callable from a descriptor? | [Typed selectors](https://github.com/CathedralOS/Omega/blob/b4d56741c69/wiki/spec/language/reflection.md#typed-declaration-selectors) supply description and identity. They confer no invocation rights. |
| What about unknown types? | [Runtime descriptions](https://github.com/CathedralOS/Omega/blob/b4d56741c69/wiki/spec/language/reflection.md#runtime-descriptions-and-access-views) cover selected metadata and explicit adapter inventories. Runtime lookup cannot instantiate new type arguments. |
| Can a debugger write while paused? | [Embedded inspection](https://github.com/CathedralOS/Omega/blob/b4d56741c69/wiki/spec/language/reflection.md#embedded-inspection-and-edits) preserves active loans and stronger flow facts. Submit validated updates at legal boundaries. |
| Can a replacement resume a previous invocation? | [Replacement](https://github.com/CathedralOS/Omega/blob/b4d56741c69/wiki/spec/build/embedding.md#replacement-and-native-equivalence) leaves running calls with the old code. Start with explicit scenario restart, preserving the device only when allowed. |

## Console bindings for saved programs

The [flashlight catalog writer](../../samples/flashlight/catalog/main.omg) uses the bundled system console to write the component catalog to standard output. Running its source evaluates the project Build. A saved Psi program cannot select the receiving host's bindings on its own. With no host selection on Linux x86-64, Omega reports that `LinuxX86ConsoleIo::write_slice` has no provider.

The host selects a reviewed package set through `OMEGA_HOST_PACKAGE_LOCK` (an absolute path) and `OMEGA_HOST_PACKAGE_LOCK_BLAKE3` (the separately approved digest of that lock). For a local review, stage the project and its dependencies in a separate workspace, run `omega packages update --project samples/flashlight/catalog --target linux_x86_64 --offline`, review the proposed packages and bindings and use `omega packages update --project samples/flashlight/catalog --offline --resume` to finish the review. Keep the host lock and its approved digest separate from the supplied program.

With both settings in the environment, `make test-catalog-psi` emits and runs the saved writer and compares its bytes with the native product. The saved program runs under Omega's normal containment limits. The host does not need to trust the producer to supply console bindings. The separate power-loss verifier returns through its entry point and needs no console.

## Read-only export inspection

[Omega's export inspection contract](https://github.com/CathedralOS/Omega/blob/4b34fba0983/wiki/spec/build/embedding.md#read-only-export-inspection) settles the discovery model. A generic inspector can verify saved Psi under loading limits and enumerate explicitly exported requirements before instantiation. An export description conveys no execution authority. Field-level reflection requires explicit schema retention by the producer. The inspector must distinguish a missing schema from a zero-field type.

The current browser inspector uses component descriptions supplied by the sample. Future script-backed components can project verified contracts into this same property viewer. The shared interface still owns labels, units, grouping and typed edits.

| Operation | Contract | Rejection case |
| --- | --- | --- |
| Enumeration | Start with the verified component export inventory. Expose only intentionally retained, visible descriptions. | Public helper absent from the inventory never appears as an action. |
| Signature description | Provide a read-only projection of each selected closed contract. Preserve ordered formals, result, access, relevant effects and links to authorized semantic schemas. Mark unavailable detail explicitly. | Missing schema must not appear as a zero-argument operation. Never synthesize a private type description. |
| Binding | Bind a typed operation through a checked adapter and the receiving instance. Keep metadata, binding and invocation distinct. | Same name and scalar widths with a different requirement, authority or revision cannot silently rebind. |
| Generic actions | An author may opt into a checked wrapper accepting a closed data-only command. Decoding constructs a candidate. The wrapper establishes the domain and checks the request before performing effects. | No generic construction of proofs, loans, capabilities or host resources from bytes. An operation may be visible yet unavailable to a generic caller. |
| Replacement | Keep descriptions bound to their artifact. Re-resolve an action for the new instance. | A stale selection cannot target a replacement by matching its old display name. |

For example, an inspector could show a new action named Set supply voltage, display its units and bounds, and construct a proposed input. The owner still checks the value and circuit state. Units, grouping and display preferences are explicit library metadata. They cannot establish a safety predicate.

## Browser and native comparison

Fabrica already emits [WebAssembly from checked circuits](trace.md). Also build the ordinary Omega scenario and device logic with Omega's own WebAssembly backend. A standalone HTML preview can host both modules. Publish build inputs, export signatures and import requirements. Compare identical stimuli and observations against the reference, native and Psi runs. Report first divergence by phase, edge and signal. Exercise instantiation, traps, integer widths, memory, repeated calls and browser interaction as examples grow. Keep browser hosting distinct from embedding the Psi interpreter.

## Delivery order

1. **Omega hosting library.** Native Omega host, independent script, shared interface, typed export call, one optional host import, bounded resume and shutdown. Prove that wrong bindings fail before the first guest effect. Keep host-generated adapters and the interpreter behind the same public API for desktop and headless consumers.
2. **Fabrica scenarios.** The counter and handheld exercise build-time selection, source and saved Psi. Keep the existing Omega Wire CompactBinary trace and engine input log as comparison points when moving to independently loaded providers. Link rejected commands to their script source when that evidence is available.
3. **Description-only inspector.** Compile the host once. Load a previously unseen component with a retained action and a private helper. Display the authorized description from saved Psi without starting an instance. Compare against the producer's selected descriptors.
4. **Checked interactive actions.** Add a deliberately exported data-only adapter. Test inaccessible actions, rejected domains, stale selections, pending host responses and replacement during active calls. Keep per-component restart as the default until a migration contract exists.

The acceptance test for the SDK is a host that never parses Psi tables by hand, never reconstructs an ABI from a string and never has to link the source compiler just to inspect or execute a saved component.
