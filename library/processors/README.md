# Processors

[Home](../../README.md) · [Thumb](#thumb) · [Cpu8](#cpu8-instruction-set) · [Cpu8Irq](#optional-interrupts) · [Clock edges](../../wiki/design/simulation.md#one-clock-edge)

## Thumb

[Thumb](thumb.fab) executes a subset of the ARMv4T Thumb instruction set. The board supplies a 16-bit instruction combinationally at the byte address `pc`. Each rising edge executes one 16-bit instruction word unless a data transfer stalls or a fault occurs. A long call (`BL`) uses two words and takes two edges.

At power-on and on synchronous `reset`, `pc` starts at `0x08000000`. The fifteen 32-bit registers `r0` through `r14`, the one-bit flags `n`, `z`, `c`, `v` and the one-bit `fault` register all start at zero.

Try the [Thumb cartridge](../../samples/thumb/README.md) to trace a memory-mapped key press and the resulting display writes.

### Encodings

| Thumb format | Hex words | Instructions | Flags written |
| --- | --- | --- | --- |
| 1 | `0000–17FF` | `LSLS`, `LSRS`, `ASRS` by immediate | NZC |
| 2 | `1800–1FFF` | `ADDS`, `SUBS` with register or 3-bit immediate | NZCV |
| 3 | `2000–27FF` | `MOVS` with 8-bit immediate | NZ |
| 3 | `2800–3FFF` | `CMP`, `ADDS`, `SUBS` with 8-bit immediate | NZCV |
| 4 | `4000–43FF` | `ANDS`, `EORS`, `TST`, `ORRS`, `MULS`, `BICS`, `MVNS` | NZ |
| 4 | `4000–43FF` | `LSLS`, `LSRS`, `ASRS`, `RORS` by register | NZC |
| 4 | `4000–43FF` | `ADCS`, `SBCS`, `NEGS`, `CMP`, `CMN` | NZCV |
| 5 | `4400–46FF` | High-register `ADD`, `CMP`, `MOV` | NZCV for `CMP` only |
| 5 | `4700–4778`, step 8 | `BX` to a Thumb address | None |
| 10 | `8000–8FFF` | `STRH`, `LDRH` with scaled 5-bit immediate | None |
| 16 | `D000–DDFF` | Conditional `B` from EQ through LE | None |
| 18 | `E000–E7FF` | Unconditional `B` | None |
| 19 | `F000–F7FF`, `F800–FFFF` | `BL` prefix and suffix | None |

Arithmetic wraps to 32 bits. N is the result sign bit and Z marks a zero result. C indicates carry on addition or absence of borrow on subtraction. V indicates signed overflow. `CMP` sets the subtraction flags and leaves its operands intact. Shifts put the last bit shifted out into C. An immediate shift field of zero preserves C for `LSLS` and encodes a shift by 32 for `LSRS` and `ASRS`.

The PC normally advances by two bytes. A taken `B` adds twice the signed 8-bit or 11-bit displacement to `pc + 4`. For example, `E7FE` branches to itself.

### Register operations

In format 4, bits 9–6 select the operation. In order from 0 through 15 these are `AND`, `EOR`, `LSL`, `LSR`, `ASR`, `ADC`, `SBC`, `ROR`, `TST`, `NEG`, `CMP`, `CMN`, `ORR`, `MUL`, `BIC` and `MVN`. Bits 5–3 select Rs and bits 2–0 select Rd.

- `TST`, `CMP` and `CMN` set flags from Rd AND Rs, Rd − Rs and Rd + Rs respectively. They leave both registers intact. Other operations write Rd.
- `ADCS` adds C to the sum. `SBCS` subtracts an extra one when C is clear. `NEGS` computes zero minus Rs.
- `MULS` writes the low 32 bits of the product in one clock. The core preserves V and chooses to preserve C, which ARMv4 leaves unspecified.
- Register shifts use the low byte of Rs. Zero preserves both Rd and C. A logical shift by 32 leaves zero in Rd and puts the last bit shifted out into C. Larger logical shifts clear both. Arithmetic right shifts by 32 or more fill Rd and C with the sign bit. A positive multiple of 32 for rotate right preserves Rd and copies bit 31 to C.

### High registers and calls

Register 13 is the stack pointer (SP), register 14 is the link register (LR) and register 15 is the program counter (PC). Watch `r13`, `r14` and `pc` in the viewer. A register read of PC gives the instruction address plus four bytes, including bit 1.

In format 5, bits 6–3 select the source. Bit 7 followed by bits 2–0 selects the destination. The core requires at least one register in the range r8–r15 for `ADD`, `CMP` and `MOV`. Writing PC with `ADD` or `MOV` clears bit 0 and stays in Thumb state. For `BX`, bit 7 and bits 2–0 must all be zero. An odd source value selects Thumb state and the core clears bit 0 to get the next address. An even target requests ARM state and raises a fault.

A long call works in two steps, each with its own visible effect on LR.

1. The prefix writes `pc + 4 + (signed_imm11 << 12)` to LR and advances PC by two.
2. The suffix adds twice its unsigned 11-bit field to the old LR, clears bit 0 and jumps there. It replaces LR with `(pc + 2) | 1` using the suffix address as PC.

All addresses wrap at 32 bits. The suffix always uses the current LR, even if the previous instruction was something else. A nested call overwrites LR. The [cartridge](../../samples/thumb/README.md#follow-the-two-returns) keeps the outer link in r8 and returns with `BX r8`.

### Memory and faults

Connect the inputs in order as `reset` (1 bit), `instruction` (16), `ready` (1) and `read_data` (16). During a transfer the core asserts either `load` or `store` and drives the 32-bit byte `address` with the base register plus twice the offset field. For stores, `data` carries the low 16 bits of the source register.

Hold the instruction at the current PC while `ready` is low. The core holds the request and its register state. On an edge with `load` and `ready` high, the core zero-extends `read_data` to 32 bits. Commit a write only when both `store` and `ready` are high. Other instructions ignore `ready`.

An unsupported encoding, an ARM-state target or an odd halfword address suppresses both requests immediately and sets `fault` on the edge, even if `ready` is low. The PC, flags and registers freeze at the offending instruction. Only reset clears the fault. Reset takes priority and suppresses both requests.

### Example with synchronous RAM

This board maps a 256-byte little-endian ROM and 256 halfwords of RAM using the low address bits. The first load edge presents the address to RAM. The next edge accepts the returned word. Save the board two directories below the repository root so the import resolves.

```text
use ../../library/processors/thumb.fab as processors
reset 1 input
instance cpu processors.Thumb reset instruction ready read_data

fetch 8 slice cpu.pc 0
one 8 const 1
second 8 add fetch one
low 8 rom fetch
high 8 rom second
instruction 16 concat high low

word 8 slice cpu.address 1
waiting 1 reg 0 first_load
available 1 not waiting
first_load 1 and cpu.load available
ready 1 not first_load
write 1 and cpu.store ready
read_data 16 ram word word cpu.data write
```

Try the halfwords `202A 2104 80C8 88CA 2A2A D100 E7FE DE00` in that order, low byte first, with zero padding to 256 bytes. The program stores 42 at byte address 10 on edge 2. The load holds the PC at `0x08000006` on edge 3 and puts 42 into `r2` on edge 4. The comparison sets Z, so `BNE` falls through to the loop at `0x0800000C`. A mismatch branches to the unsupported word `DE00` and raises a fault.

## Cpu8 instruction set

[Processor source](cpu8.fab) · [Handheld board](../../samples/handheld/board.fab)

`Cpu8` is a small accumulator processor with a 256-byte cartridge address space and a separate 256-byte data address space. The cartridge holds both instructions and lookup tables. The [scrolling board](../../samples/scrolling/README.md) maps the first page of a larger cartridge here and uses [memory-mapped registers](../bus/README.md) in the upper data addresses. The board supplies the memories and decides which writes reach peripherals.

### State and timing

The processor has three unsigned 8-bit registers and a one-bit `waiting` register. The program counter (`pc`) addresses bytes. The accumulator (`a`) holds arithmetic results. The index (`x`) addresses RAM and indexes cartridge data.

Each instruction occupies two consecutive bytes. The first byte selects the operation. The second is the operand `n`, even when the operation ignores it. Fill unused operands with zero. Execution starts at address 0. Instructions advance `pc` by 2 unless a branch is taken. All additions wrap modulo 256, including the addresses for fetch and table lookup.

All instructions complete in one rising edge except `LOAD`, which takes two. Synchronous `reset` has priority on either edge. It sets all four registers to zero, cancels a pending load and suppresses writes. Resetting the processor preserves RAM.

### Opcodes

The first column uses hexadecimal. Branches use absolute byte addresses. Conditions test the registers or button sampled at the edge. There are no stored flags.

| Byte | Instruction | Effect |
| --- | --- | --- |
| `00` | `NOP` | Advance to the next instruction. |
| `01` | `LDI n` | Set A to `n`. |
| `02` | `LDX n` | Set X to `n`. |
| `03` | `ADD n` | Add `n` to A. |
| `04` | `XOR n` | Replace A with `A XOR n`. |
| `05` | `AND n` | Replace A with `A AND n`. |
| `06` | `INX` | Increment X. |
| `07` | `LOAD` | Read the data bus at X and load the result into A on the second edge. |
| `08` | `STORE` | Write A to the data bus at X. |
| `09` | `JMP n` | Jump to `n`. |
| `0A` | `JZ n` | Jump to `n` if A is zero. |
| `0B` | `JXZ n` | Jump to `n` if X is zero. |
| `0C` | `JB n` | Jump to `n` if the button is high. |
| `0D` | `ROM n` | Load A from cartridge byte `(X + n) mod 256`. |
| `0E` | `TXA` | Copy X into A. |
| `0F` | `TAX` | Copy A into X. |

Unassigned bytes `10` through `FF` execute as `NOP`. The instruction names above describe the byte encoding. The [handheld cartridge builder](../../samples/handheld/cartridge.omg) writes the program and appends its bitmap.

### Connect the component

The [handheld](../../samples/handheld/) connects six inputs in declaration order. The first two are one bit wide. The other four carry bytes.

```text
instance cpu processors.Cpu8 reset button opcode operand rom_data screen
opcode 8 rom cpu.pc
operand 8 rom cpu.operand_address
rom_data 8 rom cpu.rom_address
screen 8 ram cpu.x cpu.x cpu.a cpu.write
```

The three combinational ROM ports read the same image at `pc`, `pc + 1` and `x + operand`. RAM samples the read address every edge. On a store, `write` is high before the edge and the RAM samples `x` and `a` together. A read at the same address returns the previous byte.

On the first edge of a load, `pc` holds and `waiting` becomes 1. On the next edge the processor captures the registered RAM output, clears `waiting` and advances `pc`. For example, in the [handheld recording](../../samples/handheld/), the processor inverts byte 2 of the first bitmap. The table shows register and memory values in hexadecimal.

| Edge | Instruction sampled | State after the edge |
| ---: | --- | --- |
| 252 | `LOAD` | X is `02`, PC holds at `16` and `waiting` is 1. |
| 253 | `LOAD` completes | A receives `1C` and PC advances to `18`. |
| 254 | `XOR FF` | A becomes `E3`. The next instruction asserts `write`. |
| 255 | `STORE` | RAM byte 2 becomes `E3`. The RAM output still shows `1C`. |

### Optional interrupts

[Cpu8Irq](irq.fab) wraps `Cpu8` with one saved context. It adds a one-bit `irq` level and an eight-bit `vector` byte address after the six ordinary inputs. It exposes the same seven outputs as `Cpu8` plus the interrupt signals below. The base processor still treats the four extension opcodes as `NOP`.

```text
use ../../library/processors/irq.fab as processors
instance cpu processors.Cpu8Irq reset button opcode operand rom_data ram_data irq vector
```

| Byte | Instruction | Foreground | Handler |
| --- | --- | --- | --- |
| `10` | `EI` | Enable interrupts after this instruction. | No effect. |
| `11` | `DI` | Disable interrupts after this instruction. | No effect. |
| `12` | `RETI` | No effect. | Restore A, X and PC over three edges. |
| `13` | `WAIT` | Advance PC, then sleep if enabled. | No effect. |

Hold `irq` high until `accept` is high at an edge. The CPU does not remember a withdrawn request. It samples `vector` only on the acceptance edge, so the controller can change priorities or masks while the request is pending. A request arriving between the two halves of `LOAD` must wait until the load has completed.

With `enabled` high, the foreground accepts a request **before** issuing the next instruction. On that edge, `saved_pc`, `saved_a` and `saved_x` capture the current registers, and a jump to the selected vector replaces the instruction. An interrupted `STORE` therefore issues only after return. With `sleeping` high, the processor jumps to its current PC on each idle edge. Acceptance wakes it and saves the address following `WAIT`.

The `handling` bit blocks nested interrupts while preserving `enabled`. On the `RETI` edge the wrapper injects `LDI saved_a`. The next two edges have `restoring` high and inject `LDX saved_x` and `JMP saved_pc`. Those fetched handler bytes have no effect. The final jump clears `handling`, so a request still high can be accepted on the next edge. The saved registers remain readable until another acceptance or reset.

Synchronous reset has priority even during return. It clears the CPU, saved registers and all interrupt state, disables interrupts and suppresses writes.
