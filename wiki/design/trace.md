# Running and inspecting a circuit

[Home](../../README.md) · [Source and FAB1](artifact.md) · [Clock edge rules](simulation.md#one-clock-edge) · [Viewer](../../source/distribution/viewer/README.md)

The [CLI](../../source/distribution/cli/) reads a source file or a saved circuit. A successful `check` verifies the graph without loading media. A `trace` additionally binds media, queues input drives and runs a [session](../../source/platform/session/). Use a separate output path for each result. Shell redirection truncates the destination before the program starts.

```sh
build/omega-program trace samples/counter/counter.fab \
  --set 6 reset 1 --set 7 reset 0 --edges 16 > build/counter.json
```

| Option | Meaning |
| --- | --- |
| `--edges COUNT` | Simulate 1–10,000 edges, starting at edge zero. Default 32. |
| `--rom PATH` | Required for ROM circuits. Supply exactly 2 raised to the address width bytes. All ROM ports read the same image. |
| `--set EDGE INPUT VALUE` | Drive before this edge. Decimal values must fit the named input. Up to 256 drives can be given in any order. The last one for the same input and edge wins. An undriven input starts at zero. |
| `--panel SIGNAL WIDTH HEIGHT` | Interpret the post-edge value as a monochrome bitmap. The dimensions must multiply to the signal width. The most significant bit is the upper left pixel. |
| `--viewer PATH` | Embed the recording and executable circuit in the [HTML template](../../source/distribution/viewer/index.html). This output contains the complete ROM. Share only media you intend to distribute. |

The CLI reads at most 65,536 bytes per circuit file and 131,072 bytes per template. Its JSON writer streams records. The viewer retains both phases for every signal, so use a short recording for wide circuits.

## Observation format

A trace is one JSON object with `format` equal to `fabrica-trace-1`. All indices are zero-based. An example with a single input follows.

```json
{
  "format": "fabrica-trace-1",
  "nodes": [{"name":"pin","width":1,"op":"input","args":[],"literal":0}],
  "groups": [{"name":"signals","nodes":[0]}],
  "edges": [{"edge":0,"before":[1],"after":[1]}]
}
```

- `nodes` follows declaration order. Each `args` entry indexes another node. The operation and literal have [FAB1 semantics](artifact.md#operations).
- `groups` collects adjacent names with the same prefix before the first underscore. The default group name is `signals`. Groups affect presentation only.
- An optional `panel` object contains `signal` (a node index), `width` and `height`.
- Each edge contains all unsigned values in node order. `before` is settled after input changes and before sampling registers. `after` is settled again after all registers commit. Use `before` to determine whether a bus transfer occurred.

## Running the same circuit offline

`build/omega-program wasm FILE` emits an import-free WebAssembly module with one fixed memory page. The [generator](../../source/compiler/circuit-to-wasm/wasm.omg) verifies the circuit and lowers its combinational schedule into straight-line instructions. Only the register commit reads from the pre-edge copy. Integer operations use 32-bit words, mask narrow outputs and explicitly handle oversized shifts. The browser needs WebAssembly bulk memory support.

| Byte offset in exported `memory` | Contents |
| ---: | --- |
| 0 | Current signal values in declaration order, little-endian unsigned 32-bit words |
| 1024 | Pre-edge values in the same order, valid after `step()` |
| 2048 | Raw ROM bytes, up to 256 bytes |

A host copies the exact ROM into memory and calls `init()` to clear inputs, seed registers and settle. Before each call to `step()`, write only declared inputs with values fitting their widths. The host owns timing and input validation. To swap a ROM, replace the bytes, call `init()` and replay from edge zero.

The standalone viewer embeds this module alongside the ROM and input schedule. It replays the original run and compares every value in both phases before enabling edits. Each edit reruns the same bounded interval. An ordinary JSON trace contains observations only. Imported files stay in playback mode.
