# Read and write two RAM banks

[Home](../../README.md) · [Circuit](board.fab) · [Clock edge rules](../../wiki/design/simulation.md#one-clock-edge)

Run `make demo` and open `build/ram.html`. The two banks each store 16 bytes. Both sample the same read address at every edge. The bank select pin chooses which bank can receive writes and which registered output drives the 4 × 2 panel.

## What to inspect

At edge 0 both banks read address 3. Bank A also writes `0xA5` to that address. After the edge the stored word is already `0xA5`, but the output still shows the old value, zero. The next read reveals the new byte.

| Edge | Selected bank | Write to address 3 | A output after | B output after | Panel |
| ---: | --- | --- | --- | --- | --- |
| 0 | A | `A5` | `00` | `00` | `00` |
| 1 | A | Disabled | `A5` | `00` | `A5` |
| 2 | B | `5A` | `A5` | `00` | `00` |
| 3 | B | Disabled | `A5` | `5A` | `5A` |
| 4–7 | A | Disabled | `A5` | `5A` | `A5` |

Choose **Inputs** at edge 2 and change `bus_write` to 4. Bank B now writes a different address while reading address 3. At edge 3 the display stays dark. Change `bus_read` to 4 at edge 3 and the second pattern appears.

## Reproduce the recording

```sh
build/omega-program trace samples/ram/board.fab \
  --edges 8 --set 0 bus_read 3 --set 0 bus_write 3 --set 0 bus_data 165 \
  --set 0 bus_enable 1 --set 1 bus_enable 0 --set 2 bus_bank 1 --set 2 bus_data 90 \
  --set 2 bus_enable 1 --set 3 bus_enable 0 --set 4 bus_bank 0 \
  --panel display_pixels 4 2 > build/ram.ftrace
```

[Save the circuit](../../wiki/design/artifact.md) with `build/omega-program build samples/ram/board.fab > build/ram.fabc`. A new run starts with zeroed memory. The file holds the bank definitions. Use a session checkpoint to resume with existing contents.
