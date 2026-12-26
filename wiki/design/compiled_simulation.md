# Compiled simulation in Omega

[Home](../../README.md) · [Circuit operations and file formats](artifact.md) · [Clock edge rules](simulation.md#one-clock-edge) · [SystemVerilog export](rtl.md)

Run `build/omega-program omega FILE` to write a self-contained Omega module to standard output. Using a source circuit or its saved artifact (FAB1, FAB2 or FAB3) gives the same code. The [generator](../../source/compiler/circuit-to-omega/generate.omg) checks the board and schedule, then emits one assignment per combinational node in dependency order. The generated evaluator needs no graph loader, simulation library or file access.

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

Each call returns a boolean. Treat state fields as read-only observations. Use the [reference simulator](../../source/simulation/) for checkpoint validation and the [session package](../../source/platform/session/) for timed input replay. This evaluator implements the current single-clock, two-state operations with up to 1,024 signals, widths of 1 to 32 bits and a total of 4,096 RAM words. Changing the circuit requires regenerating and recompiling the module. Swapping media of the same size only requires starting a new run.

## Compare with the reference simulator

From the repository root on x86-64 Linux, set `FABRICA` and `OMEGA` to your executable paths. The [test driver](../../source/compiler/circuit-to-omega/check/compare.sh) defaults to `build/omega-program` and `omega`.

```sh
export FABRICA=build/omega-program OMEGA=omega
compare=source/compiler/circuit-to-omega/check/compare.sh
"$compare" samples/counter/counter.fab
"$compare" samples/life/board.fab
"$compare" samples/ram/board.fab
"$compare" samples/handheld/board.fab samples/handheld/program.rom
"$compare" samples/cartridge_boot/board.fab samples/cartridge_boot/program.rom
```

To cover all 18 operations, also run the [operator fixture](../../tests/rtl/operators.fab) with a 256-byte ROM. This example uses Python 3 solely to create the ROM.

```sh
mkdir -p build
python3 -c 'import sys; sys.stdout.buffer.write(bytes(range(256)))' > build/ramp.rom
"$compare" tests/rtl/operators.fab build/ramp.rom
```

The driver stages a temporary Omega project, compiles the emitted module and loads the corresponding circuit artifact into the reference simulator. The [comparison](../../source/compiler/circuit-to-omega/check/compare.omg) checks initialization and input rejection. Over 1,176 edges it compares every signal before and after the edge and every allocated RAM word after the edge. The first 536 edges reproduce the [handheld](../../samples/handheld/README.md) boot with all inputs low except for a pulse on signal index 1 at edges 232–243 if that signal is an input. It then holds patterns for 32 edges at a time so multi-edge transactions can finish, then applies walking bits and changing words. A difference stops the run with a nonzero exit status. These cases test representative input sequences. They do not prove equivalence for all possible traces.
