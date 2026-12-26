# Cpu8 display bus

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
