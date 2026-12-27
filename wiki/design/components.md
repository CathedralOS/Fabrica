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

## Share components across files

A library is a `.fab` file containing component definitions and optional imports. A board imports it with `use PATH as ALIAS`. Put this example in `board.fab` at the repository root to use the [timing library](../../library/timing/).

```text
use library/timing/timer.fab as timing

enable 1 input
reset 1 input
ack 1 input
instance channel timing.Timer enable reset ack
irq 1 buf channel.pending
```

Check the library on its own, then build the board.

```sh
build/omega-program check library/timing/timer.fab
build/omega-program build board.fab > build/board.fabc
build/omega-program trace build/board.fabc --edges 20 --set 0 enable 1 \
  --viewer source/distribution/viewer/index.html > build/board.html
```

The `timing` alias belongs to this board. The [timer](../../library/timing/timer.fab) uses a separate alias to instantiate a [prescaler](../../library/timing/prescaler.fab) in its own directory. The [stopwatch](../../samples/stopwatch/) imports the same prescaler directly. Both boards use the same divider logic and keep independent state.

### Paths and names

- Declare imports outside components. Use an unquoted relative path with `/` separators. Whitespace separates tokens and `#` starts a comment. Paths resolve from the file that contains the import, even if the CLI runs in another directory.
- The project loader removes repeated separators and resolves `.` and `..` before opening files. It identifies files by the resulting path. Two different symlinks to the same file can therefore identify two libraries.
- Use a plain type name for a definition in the current file. Use `alias.Type` for a definition in a direct import. Files can define the same component name. Each alias must be unique within its file.
- Importing `timer.fab` makes its `Timer` available. To use `Prescaler` in the board itself, import `prescaler.fab` there. Aliases remain private to the file that declares them.
- The loader reads a shared dependency once per build and rejects cycles. A library cannot contain board-level signal declarations or instances. `check` accepts a library, while `build`, `trace` and the three code generators require a runnable board.
- Imports select definitions at compile time. Only instance names form signal paths. For example, the board above exposes `channel.divider.phase` in the viewer. Renaming the alias keeps the path unchanged.

A saved circuit contains the expanded hardware. Loading it requires no library lookup. Rebuild the source project to pick up changes in its libraries.

## How the compiler lowers a board

The [project loader](../../source/platform/projects/project.omg) tracks file dependencies. The compiler receives one range of source bytes per file plus a table mapping each import line to a file. The [declaration pass](../../source/compiler/source-to-circuit/design.omg) collects component scopes and remembers source lines. The [compiler](../../source/compiler/source-to-circuit/compiler.omg) expands each instance in place, depth first. Every input port becomes a named buffer whose operand resolves in the parent scope. Output annotations add no nodes. The compiler also checks unused definitions as separate roots. Those definitions contribute no signals to the final board.

The delay example produces six nodes in order, `bus`, `first.d`, `first.q`, `second.d`, `second.q` and `result`. The compiler resolves references after expansion, then invokes the ordinary circuit verifier. Missing arguments and width mismatches point to the instance site. Invalid component logic points to the defining line.

[All circuit versions](artifact.md#signal-paths) retain the full dotted names. A saved circuit can be simulated without the source file. [Omega Wire traces](trace.md) carry those same names through the embedded circuit. The viewer reconstructs the instance tree from the paths. Type names, source lines and port visibility are source-level information.

## Signal origins

Run `build/omega-program origins samples/dual_timer/board.fab > build/timer.fso` to inspect a compiled board alongside its sources. The compiler records a declaration and the immediate instance site for each signal, including bound ports. For example, `left.count` and `right.count` share a definition in the timer but point to different lines on the board. Both nested dividers point to the same instance inside the timer. The full name tells you which timer contains each divider.

```js
const {readSignalOrigins} = require('./source/distribution/inspector/origins.js');
const {files, signals} = readSignalOrigins(require('node:fs').readFileSync('build/timer.fso'));
const count = signals.find(s => s.name === 'left.count');
console.log(files[count.file].path, count.line);
console.log(files[count.instanceFile].path, count.instanceLine);
```

**Check the contents before sharing.** The map includes the normalized root path, every imported path and the complete source bytes, even for unused libraries. Absolute paths can identify local directories. The command requires a runnable source board. Saved FAB circuits omit these details. Generate the map and any matching circuit from the same revision. A map alone cannot prove that a separate circuit came from that revision.

The [writer](../../source/platform/inspection/origin.omg) emits the four ASCII bytes `FSO1`, the file count and the signal count, then the files in discovery order (root first) and the signals in circuit order. Counts, lengths, tags and numbers use Omega Wire CompactBinary unsigned integers. Each record starts with its byte length excluding that length field, then era zero and the following tagged fields in order.

| Record | Fields |
| --- | --- |
| File | 0 path blob, 1 source blob |
| Signal | 0 qualified name blob, 1 declaration file, 2 declaration line, 3 immediate instance file, 4 immediate instance line |

File indices start at zero, lines at one. A board-level signal uses zero for both instance fields. The [reader](../../source/distribution/inspector/origins.js) requires UTF-8 text, validates record boundaries, limits, unique paths and names, and checks the source tokens at the reported lines. It treats paths as display text and never opens files.

## Current limits

A project may include up to 64 files including its root and 256 import declarations. Source paths are limited to 4,096 bytes after normalization. The CLI accepts up to 65,536 bytes per source file and 262,144 bytes across the project. Together the files may define 256 components and contain 12,288 signal, instance and output statements. Each component accepts up to 16 inputs. The expanded board must fit the 4,096-signal limit, including input buffers. Each fully qualified name must fit 32 ASCII bytes including dots. The compiler reports an error for an overlong path.
