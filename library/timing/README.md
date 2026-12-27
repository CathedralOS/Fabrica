# Timing components

[Home](../../README.md) · [Components](../../wiki/design/components.md) · [Two timers](../../samples/dual_timer/) · [Stopwatch](../../samples/stopwatch/)

These source files define components for single-clock boards. Connect the one-bit inputs in the order shown. Each instance has independent state. All state starts at zero.

| Component | Inputs | Outputs |
| --- | --- | --- |
| [Prescaler](prescaler.fab) | `enable reset` | `tick` is high before every second enabled edge. |
| [Timer](timer.fab) | `enable reset ack` | `count` is a two-bit counter. `pulse` marks a wrap. `pending` holds the interrupt request. |

## Connect a timer

This complete board works from a file in a directory directly under `samples/`. Paths in `use` declarations are relative to the file that contains them.

```text
use ../../library/timing/timer.fab as timing

run 1 input
clear 1 input
ack 1 input
instance channel timing.Timer run clear ack
irq 1 buf channel.pending
```

The timer imports `prescaler.fab` from its own directory. Its instance is named `divider`, so the trace exposes `channel.divider.phase`. The board can wire the timer's three declared outputs. To build a counter with a different range, import the prescaler directly as the [stopwatch](../../samples/stopwatch/board.fab) does.

## Edge behavior

- `Prescaler` toggles its phase on each enabled edge. Disabling it holds the phase and suppresses `tick`. Use `tick` as an enable on the board's existing clock.
- `Timer` increments when it samples `tick`. On the eighth enabled edge, the count wraps from 3 to 0 and both `pulse` and `pending` rise. The pulse clears at the next edge even if the timer pauses.
- `ack` clears a pending request even while paused. A new request on the same edge takes priority.
- Synchronous `reset` takes priority over all other inputs and clears the phase, count and interrupt state.

## GBA timers

[GbaTimers](gba_timers.fab) maps four 16-bit timers onto a 16-bit data bus. The board supplies five inputs in the order shown below. Drive `write` high for one edge per accepted store, including each accepted half of a word store.

```text
use ../../library/timing/gba_timers.fab as timing

reset 1 input
address 32 input
byte 1 input
data 16 input
write 1 input
instance timers timing.GbaTimers reset address byte data write
```

| Timer | Count read / reload write | Control read / write | Writable control bits |
| --- | --- | --- | --- |
| 0 | `0x04000100` | `0x04000102` | `0x00C3` |
| 1 | `0x04000104` | `0x04000106` | `0x00C7` |
| 2 | `0x04000108` | `0x0400010A` | `0x00C7` |
| 3 | `0x0400010C` | `0x0400010E` | `0x00C7` |

`mapped` is high for byte addresses `0x04000100` through `0x0400010F`. The 16-bit `value` returns the entire addressed halfword, including for odd addresses. Unmapped reads return zero and unmapped writes have no effect. A byte write uses the low eight bits of `data`, replacing the low byte at an even address or the high byte at an odd address. The other byte comes from the stored latch. Control high-byte writes have no effect.

Set control bit 7 to enable a timer. Bits 1–0 select one tick every 1, 64, 256 or 1,024 board clocks respectively. Bit 2 on timers 1–3 selects ticks from the preceding timer's overflow instead. Bit 6 enables interrupt requests. Unused bits read as zero.

The four-bit outputs `overflow` and `requests` describe the upcoming edge. Bit 0 belongs to timer 0 in each vector. A tick at count `0xFFFF` raises the timer's overflow bit, reloads the count and can tick the next timer on that same edge. The request bit also rises if bit 6 is set. The board can latch requests in its interrupt controller.

### Timer edge behavior

- Enabling loads the reload latch into the counter and starts the divider at phase zero. For example, with reload `0xFFFE` and control `0x00C1`, the count reaches `0xFFFF` 64 clocks after the enable edge and overflows 64 clocks later.
- A running timer uses its old control and reload values on a write edge. A concurrent reload write affects the next overflow. A disabling write still consumes any tick due on that edge, then the disabled timer holds the count.
- Disabling or changing the clock selection resets the divider phase. Changing only the interrupt enable preserves the phase.
- Synchronous reset suppresses pulses, takes priority over writes and clears all four counters, reload latches, controls and divider phases.

Inspect `timers.t0.count`, `timers.t0.reload`, `timers.t0.control` and `timers.t0.phase` in the trace. Replace `t0` with `t1`, `t2` or `t3` for the other channels. This model defines behavior at board clock edges and omits hardware-specific bus and interrupt latencies.
