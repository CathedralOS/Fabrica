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
