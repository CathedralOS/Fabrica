# Circuit source and binary formats

[Home](../../README.md) · [Circuit design](circuit.md) · [Clock edge rules](simulation.md#one-clock-edge) · [Counter example](../../samples/counter/)

Each file stores a flat, single-clock digital circuit. The node count and presence of RAM determine the file version. Each node declares one named unsigned signal. The file contains all logic and register initial values. A circuit with a ROM requires the corresponding cartridge bytes when the session starts.

## Source syntax

A flat `.fab` circuit contains one signal declaration per line. For example, this three-node counter increments at every rising edge and wraps from 15 to 0.

```text
count 4 reg 0 increment
one 4 const 1
increment 4 add count one
```

Each declaration starts with `name width operation`, followed by the operands in the table below. The compiler preserves declaration order and permits forward references. Here `increment` has index 2 even though `count` uses it on line 1. Operation names are lowercase. Each local name is a case-sensitive ASCII identifier of 1–32 bytes matching `[A-Za-z_][A-Za-z0-9_]*`. Each name has a single definition within its scope.

Spaces and tabs separate words. LF, CRLF and CR terminate lines. The last line may end at the end of the file. Blank lines are ignored. A `#` starts a comment through the end of the line. Widths and literals are unsigned decimal numbers. Widths are 1–32 bits. Constants and initial register values must fit the declared width. Bit and slice offsets count from the least significant bit of the source.

## Signal paths

The compiler expands [component instances](components.md) into a flat circuit. An expanded signal keeps its path through the instances. For example, `left.divider.tick` and `right.divider.tick` identify two distinct signals. Lookup and duplicate checks use the full, case-sensitive path. A top-level signal such as `count` keeps its original name.

A path contains one or more identifiers separated by single dots. The **entire path fits in 32 ASCII bytes**, including dots. Empty segments and segments beginning with a digit are invalid. For example, `.count`, `left.`, `left..count` and `left.2count` all fail verification.

All versions store the path directly in the existing name field. The dot is a literal byte (`0x2E`). The compiled file contains the expanded nodes and their connections. See the [dual timer sample](../../samples/dual_timer/README.md) for an example.

## Operations

`a`, `b`, `c` and `d` are source names encoded as zero-based node indices. `n` is the literal field. An omitted field must be zero. Index zero is a valid reference when the operation uses that field.

| Tag | Operation and operands | Meaning and width rules |
| ---: | --- | --- |
| 1 | `input` | External input. Starts at zero and holds its driven level. |
| 2 | `const n` | Constant value. |
| 3 | `reg n a` | Initially `n`. Samples `a` at the active edge. Both signals have the same width. |
| 4 | `rom a` | Combinational byte lookup. Output is 8 bits. Address width is 1–16 bits. |
| 5 | `buf a` | Copy `a` at the same width. |
| 6 | `not a` | Bitwise complement at the same width. |
| 7 | `and a b` | Bitwise AND. Both operands match the output width. |
| 8 | `or a b` | Bitwise OR with matching widths. |
| 9 | `xor a b` | Bitwise exclusive OR with matching widths. |
| 10 | `add a b` | Sum with matching widths, wrapping at the output width. |
| 11 | `sub a b` | Difference with matching widths, wrapping at the output width. |
| 12 | `shl a b` | Logical left shift. Output width matches `a`. Any count width is allowed. |
| 13 | `shr a b` | Logical right shift with the same width rules. |
| 14 | `eq a b` | One bit indicating equality of equal-width operands. |
| 15 | `lt a b` | One bit indicating unsigned `a < b` for equal-width operands. |
| 16 | `mux a b c` | Selector `a` is one bit. Choose `b` when set, otherwise `c`. Both choices match the output width. |
| 17 | `bit a n` | One bit from `a`. Zero selects the least significant bit. The index must be below the width of `a`. |
| 18 | `ram a b c d` | Synchronous memory. Read address `a` and write address `b` have equal widths of 1–16 bits. Data `c` matches the output width and write enable `d` is one bit. |
| 19 | `slice a n` | Copy the declared number of bits from `a`, starting at bit `n`. The entire field must fit inside `a`. |
| 20 | `concat a b` | Join `a` above `b`. The result width must equal the sum of their widths, at most 32. |
| 21 | `mul a b` | Low bits of the product. Both operands match the output width. |

Shifts discard bits outside the output width. A shift count at or above that width yields zero. Registers and RAM break feedback paths. A cycle entirely through combinational nodes is invalid. Every ROM reads the same supplied byte array. All ROM addresses therefore have the same width `w`, and the supplied array must contain exactly `2^w` bytes, up to 65,536. The [animation sample](../../samples/animation/README.md) reads the full range of a 16-bit address.

## Multiply two signals

`mul` is combinational. At width `w` it keeps the low `w` bits of the product. Signed two’s complement and unsigned multiplication have the same low bits. For example, at eight bits, `255 × 255` produces 1. To keep the full product of two eight-bit values, widen both inputs first.

```text
a 8 input
b 8 input
pad 8 const 0
wide_a 16 concat pad a
wide_b 16 concat pad b
product 16 mul wide_a wide_b
```

The [color mixer](../../library/video/blend.fab) widens its five-bit channels and weights to ten bits. Each weight is at most 16, so both products and their sum fit before rounding.

## Split and join a bus

The [frame reader](../../library/video/frame_reader.fab) needs a frame number and a destination byte from one cartridge address. For an address of `0xFE03`, the following circuit gives `frame = 0xFE`, `destination = 0x03` and `swapped = 0x03FE`.

```text
address 16 input
frame 8 slice address 8
destination 8 slice address 0
swapped 16 concat destination frame
```

The result width gives the length of a slice. For example, `row 5 slice address 3` reads bits 7 through 3, inclusive. For a one-bit field, `flag 1 slice address 15` and `flag 1 bit address 15` have the same value. The two operations retain distinct tags in the saved circuit.

Concatenation preserves the declared width of each operand, including leading zeros. Both operations are combinational and use the record layout of each file version. Earlier readers reject the new tags.

## Synchronous RAM

Each `ram` declaration creates independent storage. An address width of `w` gives `2^w` words. The declared width sets the bits per word. A circuit may contain up to 262,144 words of RAM in total. Each bank has at most 65,536 words. The verifier calculates the combined depth from the address widths, including when loading a saved circuit. Every word and the registered read output start at zero.

```text
r 4 input
w 4 input
data 8 input
enable 1 input
q 8 ram r w data enable
```

On each rising edge, `q` receives the previous byte at address `r`. If `enable` is high, the memory also stores `data` at address `w`. Reading and writing the same address returns the old byte. For example, hold both addresses at 3 and write 42 on the first edge. The output stays at 0. Disable writing and sample again on the second edge to see 42. The [two-bank example](../../samples/ram/board.fab) shares address and data wires between two memories with separate enables.

## Binary layout

The first four bytes are the ASCII version. The next four hold the little-endian unsigned node count `N`. Exactly `N` records follow. Each record uses 44 bytes in FAB1–3 and 48 bytes in FAB4. The file length is `8 + record_size × N` bytes, at most 196,616. Record `i` begins at offset `8 + record_size × i`.

| Version | Node count | RAM | Operand indices |
| --- | ---: | --- | --- |
| `FAB1` | 1–256 | None | 8 bits |
| `FAB2` | 1–256 | At least one bank | 8 bits |
| `FAB3` | 257–1,024 | Optional | 10 bits |
| `FAB4` | 1,025–4,096 | Optional | 16 bits |

A board has exactly one canonical version. For example, a board with 257 constant signals uses FAB3 even though it has no operands. Existing circuits keep their original encodings.

### FAB1–3 records

| Byte offset in record | Size in bytes | Contents |
| ---: | ---: | --- |
| 0 | 1 | Full signal path length in bytes |
| 1 | 1 | Operation tag |
| 2 | 1 | Output width in bits |
| 3 | 1 | Low byte of operand `a` |
| 4 | 1 | Low byte of operand `b` |
| 5 | 1 | Low byte of operand `c` |
| 6 | 1 | Low byte of operand `d` for RAM. Zero in every other record. |
| 7 | 1 | FAB3 high bits. Zero in FAB1 and FAB2 |
| 8 | 4 | Unsigned little-endian literal `n` |
| 12 | 32 | Signal path bytes followed by zero padding to 32 bytes |

In FAB3, byte 7 holds bits 8 and 9 of each index. The pairs from least to most significant belong to `a`, `b`, `c` and `d`. For operands 255, 256, 513 and 1023, bytes 3–7 are `FF 00 01 FF E4`. Unused operands must be zero, including their high bits. Every operand must refer to an existing node.

### FAB4 records

| Byte offset in record | Size in bytes | Contents |
| ---: | ---: | --- |
| 0 | 1 | Full signal path length in bytes |
| 1 | 1 | Operation tag |
| 2 | 1 | Output width in bits |
| 3 | 1 | Reserved, always zero |
| 4, 6, 8, 10 | 2 each | Unsigned little-endian indices `a`, `b`, `c`, `d` |
| 12 | 4 | Unsigned little-endian literal `n` |
| 16 | 32 | Signal path bytes padded with zeros |

For a 4,096-signal board, RAM operands 1024, 2048, 3072 and 4095 encode as `00 04 00 08 00 0C FF 0F`. Unused operands must be zero. Every index must be less than the declared signal count. The [lockstep sample](../../samples/lockstep/README.md) uses this layout.

### Validation

Canonical encoding depends on declaration order. Modifying comments or spacing leaves the bytes unchanged. Reordering declarations can change the bytes and indices. The file omits the derived evaluation order, RAM offsets, source lines, visual layout and active session state, including RAM contents.

The [codec](../../source/circuit/artifact.omg) rejects an unknown version, invalid size, trailing data and nonzero padding. It runs the same [circuit verifier](../../source/circuit/circuit.omg) as the [source compiler](../../source/compiler/source-to-circuit/compiler.omg), including name, width, operand and cycle checks. A rejected load leaves the circuit and plan counts at zero. Use scratch storage if a failed load should preserve a running session.

See [binary format tests](../../source/circuit/artifact_test.omg) and [compiler tests](../../source/compiler/source-to-circuit/compiler_test.omg) for accepted and rejected examples.
