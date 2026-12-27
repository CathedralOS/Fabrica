# Compiled simulation in Omega

[Home](../../README.md) · [Circuit operations and file formats](artifact.md) · [Clock edge rules](simulation.md#one-clock-edge) · [SystemVerilog export](rtl.md)

Run `build/omega-program omega FILE` to write a self-contained Omega module to standard output. Using a source circuit or its saved artifact (FAB1, FAB2, FAB3 or FAB4) gives the same code. The [generator](../../source/compiler/circuit-to-omega/generate.omg) checks the board and schedule, then emits one assignment per combinational node in dependency order. The generated evaluator needs no graph loader, simulation library or file access.

## Use the module

Save the output alongside your Omega code and import it with `use generated.omg as gen;`. For the [counter](../../samples/counter/counter.fab), signal 0 is reset and signal 1 is the count.

```sh
build/omega-program omega samples/counter/counter.fab > generated.omg
```

```omega
use generated.omg as gen;

machine check_counter() -> bool8 {
    mutable state: |gen|::State;
    |gen|::initialize("", @mutable state)
        && |gen|::drive(@mutable state, 0, 0)
        && |gen|::step("", @mutable state)
        && state.edge == 1
        && state.before[1] == 0
        && state.values[1] == 1
}
```

* `SIGNAL_COUNT` is the exact length of each signal array, including for [larger circuits](../../samples/life/board.fab). The signal index is the zero-based declaration position, even if dependencies require a different evaluation order.
* `ROM_BYTES` is the exact number of bytes required by all shared read ports. Supply the same immutable bytes throughout a run. Use the empty slice `""` for boards without ROM.
* `RAM_WORDS` is the length of `state.ram`. Each bank uses a contiguous range of 32-bit slots, in declaration order. For example, the [two-bank circuit](../../samples/ram/) uses slots 0–15 for A and 16–31 for B. Each signal still has its declared width.
* `initialize(media, state)` sets inputs to zero, seeds registers, clears all memory words and RAM output signals, then computes initial signal levels. `state.edge` counts completed edges.
* `drive(state, index, value)` sets one input. It rejects an invalid index, a non-input signal or a value outside its declared width. The last drive wins and other inputs retain their levels. Combinational dependents update when `step` runs.
* `step(media, state)` settles the circuit, copies the whole sample into `state.before`, updates every register and RAM port from that sample, then settles `state.values` again. On a read and write to the same address, the output signal receives the old word and `state.ram` holds the new one. The first call completes edge zero. An uninitialized state, incorrect media size or exhausted edge counter makes the call fail.

Each call returns a boolean. Treat state fields as read-only observations. Use the [reference simulator](../../source/simulation/) for checkpoint validation and the [session package](../../source/platform/session/) for timed input replay. This evaluator implements the current single-clock, two-state operations with up to 4,096 signals, widths of 1 to 32 bits and up to 262,144 RAM words across banks of up to 65,536 words each. Changing the circuit requires regenerating and recompiling the module. Swapping media of the same size only requires starting a new run.

## Local work and terminal calls

The evaluator follows Omega’s [dispatch rules](https://github.com/CathedralOS/Omega/blob/main/wiki/spec/language/patterns.md#local-work-and-terminal-dispatch). For example, `step` checks readiness, media length and the edge limit before entering a local `match`. Only the valid arm settles the circuit and commits writes. Both arms return to the same point, where the machine reports whether the step ran.

Use `transition` at the end of a machine. Each arm returns a value, finishes with Unit, crashes directly or calls a single successor. Compute shared arguments before dispatch. Keep path-specific work behind its guard. For example, the generator calls `emit_verified` only after the schedule matches the verified plan.

## Compare with the reference simulator

From the repository root on x86-64 Linux, set `FABRICA` and `OMEGA` to your executable paths. The [test driver](../../source/compiler/circuit-to-omega/check/compare.sh) defaults to `build/omega-program` and `omega`.

```sh
export FABRICA=build/omega-program OMEGA=omega
compare=source/compiler/circuit-to-omega/check/compare.sh
"$compare" samples/counter/counter.fab
"$compare" samples/life/board.fab
"$compare" samples/lockstep/board.fab
"$compare" samples/ram/board.fab
"$compare" samples/handheld/board.fab samples/handheld/program.rom
"$compare" samples/cartridge_boot/board.fab samples/cartridge_boot/program.rom
```

Together with the [operator fixture](../../tests/rtl/operators.fab), these circuits cover all 21 operations. Products use wrapping Omega multiplication followed by a mask at the declared width. The fixture uses a 256-byte ROM and checks field extraction and concatenation at both ends of a 32-bit word.

```sh
"$compare" tests/rtl/operators.fab samples/handheld/program.rom
```

The driver stages a temporary Omega project, compiles the emitted module and loads the corresponding circuit artifact into the reference simulator. The [comparison](../../source/compiler/circuit-to-omega/check/compare.omg) checks initialization and input rejection. By default it runs for 2,176 edges and compares every signal before and after the edge and every allocated RAM word after the edge. The first 1,536 edges include two input pulses. The [handheld](../../samples/handheld/README.md) samples its button on signal 1 at edges 232–243. The [sprite board](../../samples/sprites/README.md) samples right on signal 2 at edges 256–767 and completes the first pickup. Other circuits receive the same pulses wherever those indices are inputs. It then holds patterns for 32 edges at a time so multi-edge transactions can finish, then applies walking bits and changing words. A difference stops the run with a nonzero exit status. These cases test representative input sequences. They do not prove equivalence for all possible traces.

For free-running circuits, `--unforced COUNT` leaves every input at its initial zero level. Use it to observe a complete [LCD frame](../../samples/gba_lcd/README.md) plus the next line. The [DMA board](../../samples/dma/README.md) runs for 7,000 edges to cover the full cartridge transfer under contention. The driver still compares all signals and RAM on every edge.

```sh
"$compare" --unforced 282128 samples/gba_lcd/board.fab samples/gba_lcd/chart.rom
"$compare" --unforced 282128 samples/gba_lcd/color.fab samples/gba_lcd/chart.rom
```
