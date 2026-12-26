# Components and instances

[Home](../../README.md) · [Operations](artifact.md#operations) · [Dual timer](../../samples/dual_timer/README.md) · [Viewer](../../source/distribution/viewer/README.md)

A component is a reusable circuit definition. Each instance has its own signals, registers and RAM. All instances share the board clock. ROM ports read the same cartridge.

## A pair of delay registers

Save this as `delay.fab`. The board sends its input through two instances of the same one-edge delay.

```text
component Delay
    d 8 input
    q 8 reg 0 d
    output q
end

bus 8 input
instance first Delay bus
instance second Delay first.q
result 8 buf second.q
```

From the repository root, build with `make`, then run the following command and open `build/delay.html`.

```sh
build/omega-program trace delay.fab --edges 4 --set 0 bus 42 --set 1 bus 7 \
  --viewer source/distribution/viewer/index.html > build/delay.html
```

| Edge | Sampled bus | First register after | Second register after |
| ---: | ---: | ---: | ---: |
| 0 | 42 | 42 | 0 |
| 1 | 7 | 7 | 42 |
| 2 | 7 | 7 | 7 |

Both registers sample the same pre-edge state. At edge 0 the second register still sees the first register's initial value. Swapping the two instance lines leaves the timing unchanged.

## Wiring rules

- Write `component NAME` and `end` on separate lines at board level. A component may contain instances of other components. Definitions and signal references can appear before or after their uses in the same file.
- Each local `input` declares a port. In `instance NAME TYPE ARGUMENTS...`, supply one signal per input in declaration order. Widths must match exactly. Only board inputs accept external drives.
- Declare each public signal on a separate `output NAME` line. At least one output is required. Its width comes from the local signal declaration. A parent uses `instance.output` to refer to it.
- Board and component scopes have separate signal namespaces. Instances and signals within one scope must have unique names. A definition cannot capture a wire from its caller.
- Expose a nested output through a local signal, for example `tick 1 buf divider.tick` followed by `output tick`. A reference such as `left.divider.tick` is available for inspection, but only `left.tick` is visible to the board's wiring.
- Recursive instantiation is an error. Feedback between instances is legal when every cycle crosses clocked state. The verifier checks this across component boundaries.

## How the compiler lowers a board

The [declaration pass](../../source/compiler/source-to-circuit/design.omg) collects component scopes and remembers source lines. The [compiler](../../source/compiler/source-to-circuit/compiler.omg) expands each instance in place, depth first. Every input port becomes a named buffer whose operand resolves in the parent scope. Output annotations add no nodes. The compiler also checks unused definitions as separate roots. Those definitions contribute no signals to the final board.

The delay example produces six nodes in order, `bus`, `first.d`, `first.q`, `second.d`, `second.q` and `result`. The compiler resolves references after expansion, then invokes the ordinary circuit verifier. Missing arguments and width mismatches point to the instance site. Invalid component logic points to the defining line.

[FAB1 and FAB2](artifact.md#signal-paths) retain the full dotted names. A saved circuit can be simulated without the source file. [Omega Wire traces](trace.md) carry those same names through the embedded circuit. The viewer reconstructs the instance tree from the paths. Type names, source lines and port visibility are source-level information.

## Current limits

A file may define 256 components and contain 768 signal, instance and output statements in total. Each component accepts up to 16 inputs. The expanded board must fit the usual 256-signal limit, including input buffers. Each fully qualified name must fit 32 ASCII bytes including dots. The compiler reports an error for an overlong path.
