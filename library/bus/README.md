# Bus components

[Processor](../processors/README.md) · [Bus circuit](display.fab) · [Display controller](../video/scan.fab) · [Working board](../../samples/scrolling/board.fab)

`DisplayBus` connects an eight-bit data port to work RAM, buttons and display registers. The [scrolling example](../../samples/scrolling/README.md) uses it with a Cpu8. A different bus master can use the same port.

## Connections

Connect the six inputs in declaration order. The following lines come from the example.

```text
instance io bus.DisplayBus reset cpu.x cpu.a cpu.write buttons scan.boundary
instance scan video.Scan64x32 reset io.page io.scroll_x io.scroll_y
screen 8 ram scan.destination scan.destination scan.pixels scan.write
```

`address` and `data` each carry eight bits. `buttons` carries five. The other inputs are one bit each. Connect `io.read` to the processor's data input. The processor samples this byte on the second edge of a load.

## Address map

Addresses are hexadecimal. Every read takes one edge. The table shows `DisplayBus`. Narrow registers read back with zeros in the upper bits. A write stores only the connected low bits.

| Address | Read | Write |
| --- | --- | --- |
| `00–EF` | Work RAM, 240 accessible bytes | Store one byte |
| `F0` | Horizontal offset, bits 5–0 | Set `scroll_x` |
| `F1` | Vertical offset, bits 4–0 | Set `scroll_y` |
| `F2` | Cartridge page, bits 7–0 | Set `page` |
| `F3` | Buttons, bits 4–0 | Ignored |
| `F4` | Frame pending, bit 0 | Acknowledge with any value |
| `F5–FF` | Zero | Ignored |

The RAM has 256 physical words. The top 16 addresses select the ports and cannot write the underlying RAM. The reader samples the address selection and the old port value on the same edge as the RAM read. This keeps `read` correct even when the address changes on every edge. Reading a register on a write edge returns its old value.

Each high `boundary` sets `pending`. It stays high until acknowledged. If the two events coincide, the new frame wins. Multiple unacknowledged frames share one flag. A synchronous reset clears the flag and offsets, selects page 1, suppresses writes and preserves RAM. The read still samples the pre-edge value.

## Eight-bit scroll offsets

Use [`WideDisplayBus`](wide.fab) for a 256 × 256 pixel map. It takes the same six inputs in the same order. The outputs retain their names. Only `scroll_x` and `scroll_y` change width, both to eight bits.

```text
use ../../library/bus/wide.fab as bus
instance io bus.WideDisplayBus reset cpu.x cpu.a cpu.write buttons scan.boundary
```

Addresses `F0` and `F1` store and return all eight bits. For example, writing `E1` to `F1` sets the vertical offset to 225. The write edge still reads the previous offset. A read of `F1` on the next edge returns `E1`.

The wrapper keeps the low bits in `DisplayBus` and stores the two extra horizontal bits and three extra vertical bits alongside it. It samples the selected high bits on the same edge as the original port read, including on reset. Switching to another address immediately after a scroll access adds no delay. Work RAM, the page selector, buttons and frame acknowledgement keep the timing above.

## Scan timing

`Scan64x32` writes one byte of the active picture per edge, in order from 0 to 255. The final write raises `boundary`. That edge samples all three display registers for the next scan. A CPU store on the same edge changes the register after sampling, so it first affects the scan after that one. This lets software update more than one setting during a frame.

Reset suppresses the write and boundary, returns the destination to zero and selects page 1 with no offset. Display RAM retains its data. A full redraw takes 256 enabled edges.

## Two-source interrupt controller

[`Interrupts2`](interrupts.fab) latches two independent requests and presents one interrupt to the processor. It can run alongside either display bus. The [interrupt example](../../samples/interrupts/board.fab) gives the raster interrupt priority over the frame boundary.

```text
use ../../library/bus/interrupts.fab as bus_irq

high 1 const 1
raster_vector 8 const 112
frame_vector 8 const 128
instance irq bus_irq.Interrupts2 reset raster scan.boundary high high raster_vector frame_vector cpu.accept
```

The inputs in order are `reset`, `request0`, `request1`, `enable0`, `enable1`, `vector0`, `vector1` and `accept`. Each vector is an eight-bit address. All other inputs are one bit.

- A high request sets its `pending0` or `pending1` flag on the clock edge. Each flag remembers one or more requests even while its enable is low.
- `irq` is high when at least one enabled source is pending. Source 0 wins a tie. The eight-bit `vector` follows the selected source's current address and reads zero when idle. A selected source can also have address zero, so use `irq` to detect an interrupt.
- The processor can derive `accept` from `irq` and `vector`. When it accepts an interrupt, only the selected source sees `ack0` or `ack1` high. Its pending flag clears on the edge unless another request for the same source is high.
- Reset immediately forces `irq`, `vector` and both acknowledgements to zero. The reset edge clears both pending flags even if requests are high.

## Byte transfers and arbitration

[`Dma8`](dma.fab) copies bytes between two 16-bit addresses. [`Arbiter2`](arbiter.fab) grants one of two masters access to the bus. The [DMA example](../../samples/dma/board.fab) gives a video reader priority over the copy engine. The [test circuit](../../tests/dma_unit.fab) uses a higher-priority writer to exercise contention on both reads and writes.

```text
use ../library/bus/dma.fab as copy
use ../library/bus/arbiter.fab as bus

instance arb bus.Arbiter2 reset ready rival dma.request
instance dma copy.Dma8 reset start source destination count arb.grant1 ram
commit 1 and arb.grant1 dma.write
```

**Starting a transfer.** Pulse `start` for one edge while `busy` is low. That edge captures `source`, `destination` and `count`, each 16 bits. The first read request appears immediately after the edge. The engine ignores starts while busy, including on the final write edge. Holding start high can launch another transfer when idle.

**Sharing the bus.** The arbiter inputs are `reset`, `ready`, `request0` and `request1`. All are one bit. With ready high, port 0 wins ties. Reset or low ready suppresses both grants. A continuous request on port 0 can block port 1 indefinitely. The board selects the granted master's address and write data. Gate writes with the grant as shown above.

| Phase | DMA outputs while `request` is high | Effect of a grant at the edge |
| --- | --- | --- |
| Read | `write = 0`, `address` is the source | The bus samples the source address. Its byte must appear on `read` in the following cycle. |
| Write | `write = 1`, `address` is the destination, `data` is the returned byte | Store the byte, increment both addresses and decrement `remaining`. |

The read response belongs to the previous grant, even if another master wins the current cycle. The engine can write immediately on the edge following a granted read. If stalled it keeps the byte and destination stable until granted. With uninterrupted grants, a copy of N bytes takes 2N edges after launch.

Both addresses wrap from `FFFF` to `0000`. Copies proceed forward, so a write to a later source address changes what a subsequent read will return. The engine never buffers the whole transfer.

**Completion and reset.** The final write clears `busy` and raises `done` for one cycle. A zero count raises `done` immediately after the start edge without requesting the bus. Reset suppresses requests and writes immediately. The reset edge clears the transfer state, including any buffered byte, `remaining` and `done`. Earlier writes stay in memory.

## 32 KiB work RAM

[WorkRam32K](work_ram.fab) connects a 16-bit data bus to synchronous RAM at byte addresses `0x03000000–0x03007FFF`. Only even halfword addresses in the window match. The low 14 halfword address bits select one of 16,384 words. Use `work.mapped` to select `work.value` in the read multiplexer.

The [Thumb board](../../samples/thumb/board.fab) connects the processor through a byte selector. Clearing address bit 0 selects the containing halfword. The original bit selects the byte within it.

```text
align 32 const 4294967294
aligned 32 and cpu.address align
high 1 bit cpu.address 0
byte_store 1 and cpu.byte cpu.store
work_read 1 or cpu.load byte_store
instance work_data bus.ByteLanes16 cpu.byte high cpu.data work.value
instance work bus.WorkRam32K reset aligned work_read cpu.store work_data.merged stall
```

Connect `work.ready` to the master. Keep the request and address steady while waiting. The `stall` input blocks acceptance on the whole bus, including accesses outside this window.

| RAM inputs | Operation without stalls |
| --- | --- |
| `store` | Write the full halfword in one clock. |
| `load` | Present the address for one clock and accept the registered data on the second. |
| `load` and `store` | Read the old halfword on the first clock. Write the merged data on the second. |

`ByteLanes16` takes a byte enable, a high-byte selector, a 16-bit input and a previous halfword. With the enable set it replaces the selected byte with bits 0–7 of the input. Otherwise it passes the entire input through. The same component can update a register without an extra clock when its previous value is already available.

Reset cancels a pending read and suppresses writes. The memory keeps previously written data. See the [startup check](../../samples/thumb/README.md#check-work-ram-at-startup) for the two halves of a stack-relative load.

## GBA keypad

[GbaKeypad](gba_keypad.fab) takes the raw 32-bit byte address, a byte selector, 16-bit data, an accepted store pulse and ten active-high button inputs. Pack `pressed` from bit 0 to bit 9 in the order A, B, Select, Start, Right, Left, Up, Down, R, L.

```text
use ../../library/bus/gba_keypad.fab as buttons
instance keypad buttons.GbaKeypad reset cpu.address cpu.byte cpu.data commit pressed
```

The output `mapped` covers `0x04000130` through `0x04000133`. The 16-bit `value` returns the aligned halfword at either byte address and zero elsewhere. A byte store uses bits 0–7 of `data` to replace the selected lane.

| Halfword address | Register | Behavior |
| --- | --- | --- |
| `04000130` | KEYINPUT | Read-only `keys`. A pressed button reads as zero. With all buttons released this reads `0x03FF`. |
| `04000132` | KEYCNT | Read or write `control`. Bits 0–9 select keys, bit 14 enables requests and bit 15 selects the matching rule. Reserved bits read as zero. |

With bit 15 clear, any selected key suffices. With it set, all selected keys must be down. Extra keys have no effect in either mode, and an empty selection never matches. For example, `0xC003` enables a request for holding A and B together.

This model samples the enabled match once per board clock. The one-bit `request` is high before the first edge that samples a match. A KEYCNT write takes effect on the following sample, so enabling requests while the selected keys are already down can trigger one. Clearing IF while the condition remains true does not retrigger it. The enabled match must first go low for a sample. Synchronous reset suppresses requests and clears KEYCNT and the previous match. KEYINPUT continues to follow the pins.

## GBA DMA3

[GbaTimedDma3](gba_dma3.fab) copies data on a 16-bit bus. Software can start a block immediately or on entry to VBlank or HBlank. The [Thumb board](../../samples/thumb/board.fab) gives DMA3 ownership of the memory bus while its registered `busy` level is high.

```text
use ../../library/bus/gba_dma3.fab as transfers
height 8 const 160
visible_row 1 lt screen.line height
dma_hstart 1 and visible_row screen.hstart
instance dma transfers.GbaTimedDma3 reset cpu.address cpu.byte cpu.data commit work.ready memory screen.vstart dma_hstart
dma_address 32 mux dma.storing dma.destination dma.source
```

The first five inputs are synchronous `reset`, the CPU's raw 32-bit byte address, a byte selector, 16-bit data and an accepted store pulse. Next come `grant` and the 16-bit memory response `read`. The board supplies the memory map and wait states.

The last two inputs, `vstart` and `hstart`, are one-edge pulses. Supply `hstart` only for visible lines 0–159. Testing the VBlank flag alone would also select the hidden line 227. For a board without LCD triggers, use `GbaDma3` with the same first seven inputs. That interface supports immediate transfers only and rejects both blanking modes.

### Programming a transfer

`mapped` covers addresses `0x040000D4` through `0x040000DF`. Each byte address selects its containing halfword. A byte write replaces one lane with the low eight bits of the incoming data. The channel ignores programming writes while busy.

| Halfword address | Register | Behavior |
| --- | --- | --- |
| `040000D4`, `040000D6` | DMA3SAD | Source address, low half first. Keeps bits 0–27. |
| `040000D8`, `040000DA` | DMA3DAD | Destination address, low half first. Keeps bits 0–27. |
| `040000DC` | DMA3CNT_L | Number of transfer units. Zero means 65,536. |
| `040000DE` | DMA3CNT_H | Control. Setting bit 15 enables a supported transfer. |

Only the control register reads back through `value`. Other addresses return zero. The `control` output exposes the register at all times. Bits 0–4 read as zero.

| Control bits | Meaning |
| --- | --- |
| 5–6 | Destination mode. Increment, decrement, fixed or increment and reload, in that order. |
| 7–8 | Source mode. Increment, decrement or fixed. Code 3 is reserved. |
| 9 | Repeat on the next matching blanking event. Ignored for immediate copies. |
| 10 | Unit width. Zero selects 16 bits and one selects 32 bits. |
| 11 | Game Pak DRQ. Unsupported, leave clear. |
| 12–13 | Start timing. Codes 0, 1 and 2 select immediate, VBlank and HBlank respectively. Code 3 is unsupported. |
| 14 | Request an interrupt on every block completion. |
| 15 | Enable. Clears after a one-shot transfer or an unsupported configuration. |

The controller leaves enable clear for a reserved source mode, DRQ or unsupported timing. Other writable bits retain their programmed values. Enabling the channel loads the programmed count and aligns both starting addresses down to the unit width. Address updates wrap at 28 bits.

### Starting and repeating blocks

`launch` is high before the edge that starts a block. An immediate transfer starts on the accepted enable write. A blanking transfer first raises `armed` and waits for a later matching pulse. The processor can still use the bus while the channel waits. A pulse coincident with the enable write has no effect. The first read is presented in the clock following the launch edge.

An armed channel accepts only a control write that explicitly clears bit 15. This cancels the pending transfer, clears `remaining` and wins over a simultaneous trigger. Disable the channel before reprogramming it. While busy the channel ignores programming writes and blanking events, including on the final granted write. It never queues a missed event.

When a timed block completes with repeat enabled, `busy` goes low and `armed` goes high. The count reloads immediately. The source continues from the address reached at completion. The destination also continues in modes 0–2. Mode 3 increments during the block and restores the programmed destination for the next block. For example, an HBlank copy in mode 3 can send consecutive rows of source data to the same display register range.

### Bus timing

While `busy` is high, use `source` for reads. When `storing` is high, use `destination` and drive `payload` onto the write bus. Each granted edge accepts exactly one halfword. Without a grant the channel holds the current phase, addresses and buffered data.

| Unit | Granted operations in order |
| --- | --- |
| 16 bits | Read, write. |
| 32 bits | Read low, read high, write low, write high. The high half is at the unit address plus two, even in decrement mode. |

The final write of each unit updates both addresses and decrements the 17-bit `remaining` count. On the last granted write of each block, `complete` is high before the edge. With bit 14 set, `request` is high on that same edge so the interrupt controller can latch it. Synchronous reset cancels any pending transfer and clears the channel. Earlier accepted writes remain in memory. This model omits hardware startup delays and arbitration with other DMA channels.

## GBA interrupt registers

[GbaInterrupts](gba_irq.fab) collects up to 14 interrupt sources on a 16-bit bus. The [Thumb board](../../samples/thumb/board.fab) connects [VBlank, HBlank and line match](../video/README.md#display-status-and-interrupt-requests) to bits 0–2, overflow requests from [four timers](../timing/README.md#gba-timers) to bits 3–6, [DMA3 completion](#gba-dma3) to bit 11 and the [keypad](#gba-keypad) to bit 12. Bits 7–10 and 13 are tied low.

```text
instance irq interrupts.GbaInterrupts reset cpu.address cpu.byte cpu.data commit requests
```

Supply the raw 32-bit address, a byte selector, 16-bit data, a one-edge accepted store and a 14-bit request vector. The output `mapped` covers both byte addresses of each register. The 16-bit `value` is zero outside those addresses and otherwise returns the aligned halfword. The master selects the byte on reads. Byte stores use the low eight bits of the incoming data and the address selects the lane.

| Halfword address | Register | Effect of a write |
| --- | --- | --- |
| `04000200` | IE | Replace the selected bits of `enabled` (bits 0–13). |
| `04000202` | IF | Clear each flag in `pending` (bits 0–13) whose corresponding data bit is one. |
| `04000208` | IME | Replace `master` (bit 0). An upper byte write has no effect. |

Reserved bits read as zero. A byte write leaves the other lane unchanged. An incoming request sets its flag even when disabled or acknowledged on the same edge. Synchronous reset clears all three registers and takes priority over requests. The output `line` is high while IME is set and at least one enabled request is pending.

The [timer cartridge](../../samples/thumb/scope.md) reads IF directly. The board exposes `irq.line` for inspection. Entering an ARM exception handler remains outside this Thumb core.
