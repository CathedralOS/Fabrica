# Simulation and conformance

[Home](../../README.md) · [Circuit format](circuit.md) · [Cartridge boot sample](../../samples/cartridge_boot/README.md)

The reference simulator defines the expected behavior of a checked circuit for a given sequence of inputs. Faster executors must reproduce that behavior at the agreed observation points.

The current [reference implementation](../../source/simulation/) supports registers and combinational ROM. Build synchronous resets and enables with multiplexers on register inputs. Writable memory and additional clock domains remain design goals.

## Initial scope

Start with a single rising-edge clock, explicitly initialized state, fixed-width binary values, one driver per net, and acyclic combinational logic between state elements. Support synchronous reset with declared priority over the normal update. A register holds its old value when its enable is low and reset is inactive.

For the first memory model, use a single write port and a synchronous read port. On a simultaneous read and write of the same address, the read returns the old word. Model a read-only combinational ROM as a distinct component. Reject unsupported timing or initialization rules instead of silently substituting zeros.

## One clock edge

Number active edges from zero. A power-on operation establishes initial state before edge zero. The run record fixes the external input sequence. Order input changes by edge and sequence number. The last change to a pin before sampling determines its level.

| Phase | Action |
| --- | --- |
| Apply | Deliver input changes assigned to this edge. Retain levels on unchanged pins. |
| Settle | Evaluate combinational paths in dependency order. Capture pre-edge probes. |
| Sample | Compute each register update and memory transaction from the same settled state. |
| Commit | Publish all state changes simultaneously. |
| Settle again | Recompute affected outputs. Capture post-edge probes and evaluate stop conditions. |

A completed edge is a safe pause point. A recorded bus transfer describes the values sampled at the edge. A post-edge address may already point to the next transfer. Label every trace with the sampling phase.

For example, two registers start with `a = 1` and `b = 0`. Wire `a.next = b` and `b.next = a`.

| Edge | Before | After |
| --- | --- | --- |
| 0 | a = 1, b = 0 | a = 0, b = 1 |
| 1 | a = 0, b = 1 | a = 1, b = 0 |

Sequential assignments to live state would lose one value. Reversing declaration order or changing how evaluation is partitioned must give the same rows.

## Time, state and replay

Use integer edge numbers for the single-clock model. Wall time determines how quickly the host attempts to run. Pausing the window, drawing slowly or changing playback speed cannot change guest timing.

A checkpoint records the circuit identity, state schema, bound media identities, register and memory state, device internals, pending events, clock phase and input log position. Store the state of simulated peripherals alongside the processor. Exclude host handles, rendering caches and borrowed pointers. Validate the checkpoint against the session before replacing live state.

To step backward, restore the nearest earlier checkpoint and replay inputs to the requested edge. Editing a historical input creates a separate continuation. Keep the old trace available for comparison. Effects such as audio output and saving cartridge data need an explicit playback or commit policy so replay cannot repeat an external write.

## Conformance

Compare the reference executor and compiled evaluator with identical circuit, media, initial state and input log. Report the earliest difference with the edge, sampling phase, signal identity and both values. A matching final screenshot alone can miss a dropped bus transaction.

- Swap registers, reverse declaration order and check both sampling phases.
- Exercise enable and reset together and check memory read-during-write.
- Run the same circuit from a fresh build and a verified saved file.
- Restore a checkpoint with pending input and compare the remainder of the trace.
- Run with and without a viewer. Changing probe selection must preserve functional outputs.
- Compare the [cartridge bus and panel trace](../../samples/cartridge_boot/README.md#expected-trace) across executors.

A compiled evaluator can group operations, pack storage or skip idle intervals only when it preserves observable behavior. If a requested probe has been optimized out, rebuild with the probe retained or report that it cannot be observed.

## Fidelity and extensions

Additional clocks require an exact common timeline and a rule for simultaneous edges. Other extensions include asynchronous resets, unknown and high-impedance values, multiple drivers, contention, and timing checks. Keep unsupported features explicit in the artifact and at target admission.

For existing hardware, record the source of each timing rule and a test that distinguishes it from plausible alternatives. Distinguish documented behavior, measurements, inferences and unknowns. A digital simulation alone cannot establish analog behavior, physical layout, transistor timing or the original chip's internal design.
