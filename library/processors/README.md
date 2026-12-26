# Cpu8 instruction set

[Home](../../README.md) · [Processor source](cpu8.fab) · [Handheld board](../../samples/handheld/board.fab) · [Clock edges](../../wiki/design/simulation.md#one-clock-edge)

`Cpu8` is a small accumulator processor with a 256-byte cartridge address space and a separate 256-byte data address space. The cartridge holds both instructions and lookup tables. The [scrolling board](../../samples/scrolling/README.md) maps the first page of a larger cartridge here and uses [memory-mapped registers](../bus/README.md) in the upper data addresses. The board supplies the memories and decides which writes reach peripherals.

## State and timing

The processor has three unsigned 8-bit registers and a one-bit `waiting` register. The program counter (`pc`) addresses bytes. The accumulator (`a`) holds arithmetic results. The index (`x`) addresses RAM and indexes cartridge data.

Each instruction occupies two consecutive bytes. The first byte selects the operation. The second is the operand `n`, even when the operation ignores it. Fill unused operands with zero. Execution starts at address 0. Instructions advance `pc` by 2 unless a branch is taken. All additions wrap modulo 256, including the addresses for fetch and table lookup.

All instructions complete in one rising edge except `LOAD`, which takes two. Synchronous `reset` has priority on either edge. It sets all four registers to zero, cancels a pending load and suppresses writes. Resetting the processor preserves RAM.

## Opcodes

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

## Connect the component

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

## Optional interrupts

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
