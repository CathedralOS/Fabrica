# Simulation and conformance

[Home](../../README.md) · [Circuit format](circuit.md) · [Cartridge boot sample](../../samples/cartridge_boot/README.md)

The reference simulator defines the expected behavior of a checked circuit for a given sequence of inputs. Faster executors must reproduce that behavior at the agreed observation points.

The current [reference implementation](../../source/simulation/) supports registers, combinational ROM and [synchronous RAM](../../samples/ram/). Use multiplexers on register inputs to specify reset and enable priority.

## Initial scope

A board has one rising-edge clock, initialized state, fixed-width binary values, one driver per signal and acyclic combinational logic between state elements. Registers and synchronous RAM outputs both break combinational feedback paths.

A ROM reads an immutable media image as soon as its address settles. A RAM samples both addresses, write data and write enable at each rising edge. The registered read output receives the old word at the read address. With write enable high, the bank also stores the sampled data at the write address. A disabled write leaves storage unchanged and the read still takes place.

Each RAM starts with zero output and zeroed words. Equal-width read and write addresses of 1–16 bits select a bank depth of `2^width` words. Each word holds the declared 1–32 bits. The verifier assigns disjoint ranges in declaration order, with up to 262,144 words across the board. For example, the [Thumb board](../../samples/thumb/README.md#check-work-ram-at-startup) assigns the first 65,536 words to video RAM and the next 16,384 to work RAM. Each bank has its own local address zero. [Circuit artifacts](artifact.md#synchronous-ram) store the definitions. The simulator holds the live contents.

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

An [in-memory checkpoint](../../source/simulation/checkpoint.omg) owns a copy of the edge count, retained inputs, signal samples and RAM contents. It borrows the immutable circuit and media for identity checks. Restore compares every node definition and every media byte before replacing the live state. For instance, changing only a RAM write-enable connection invalidates the checkpoint.

The [session](../../source/platform/session/) keeps the timed input log separately. Seeking to `n` starts from power-on and replays `n` edges. An event assigned to edge `n` remains pending. To replay from an earlier checkpoint, restore the saved state and advance against the same input log. Changing later inputs produces a different continuation.

Within a replay, the circuit, plan, ROM and input log stay fixed. The first step and every edge with scheduled input changes settle the circuit before sampling. Between those edges, the preceding post-edge values already give the next pre-edge samples. The [replay cursor](../../source/platform/session/session.omg) can use `step_held` until the next input is due. It still samples registers and RAM and settles the outputs after every clock. Start a fresh cursor with `next_input = 0` when restoring a standalone state, which can include a drive that has yet to settle.

## Conformance

Compare the reference executor and compiled evaluator with identical circuit, media, initial state and input log. Report the earliest difference with the edge, sampling phase, signal identity and both values. Comparing every allocated RAM word after each edge catches a wrong write even if no later read observes it. The [native comparison harness](compiled_simulation.md#compare-with-the-reference-simulator) checks signal samples and memory contents.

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
