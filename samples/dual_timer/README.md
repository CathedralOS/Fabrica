# Two timers with a shared interrupt

[Home](../../README.md) · [Board source](board.fab) · [Clock edge rules](../../wiki/design/simulation.md#one-clock-edge)

Each channel counts from 0 to 3 and wraps every eight enabled clock edges. On wrap, `pulse` goes high for one edge and `pending` stays high until acknowledged or reset. The board drives `irq` whenever either channel has a pending interrupt.

![Both timer channels and their shared interrupt at edge 7](board.png)

The [board](board.fab) imports the [timing library](../../library/timing/) and instantiates `Timer` twice. Inside [timer.fab](../../library/timing/timer.fab), each timer instantiates a [prescaler](../../library/timing/prescaler.fab) named `divider`. The prescaler toggles a one-bit phase and advances the counter every second enabled edge. Disabling a channel freezes both its count and its phase.

```text
use ../../library/timing/timer.fab as timing

# After the board input declarations
instance left timing.Timer left_enable left_reset ack
instance right timing.Timer right_enable right_reset ack
irq 1 or left.pending right.pending
```

The three arguments connect to `enable`, `reset` and `ack` in declaration order. Only the acknowledge line is shared. The board can use the exported `count`, `pulse` and `pending` signals of each timer. The trace also exposes internal signals such as `left.divider.phase` for inspection.

## Try it

Run `make demo` and open `build/dual_timer.html`. At edge 7 select **left**, then **divider** to inspect the prescaler. The signal tree and waveform controls keep the edge selected as you move between [instances](../../wiki/design/components.md).

To vary the timing, rerun the underlying command with different input edges.

```sh
build/omega-program trace samples/dual_timer/board.fab --edges 26 \
  --set 0 left_enable 1 --set 3 right_enable 1 \
  --set 8 ack 1 --set 9 ack 0 \
  --set 11 left_enable 0 --set 14 left_enable 1 \
  --set 16 right_reset 1 --set 17 right_reset 0 \
  --set 18 ack 1 --set 20 ack 0 \
  --viewer source/distribution/viewer/index.html > build/dual_timer.html
```

Select the **After** phase. Watch `left.count`, `right.count`, `left.divider.phase`, both `pulse` signals and `irq`.

| Edge | Left count | Right count | IRQ | What happened |
| ---: | ---: | ---: | ---: | --- |
| 7 | 0 | 2 | 1 | Left wraps first. |
| 8 | 0 | 3 | 0 | Acknowledge clears the request. |
| 10 | 1 | 0 | 1 | Right wraps. |
| 11–13 | 1 | 0 → 1 | 1 | Left pauses halfway through a count. Right keeps running. |
| 14 | 2 | 2 | 1 | Left resumes from phase 1 and counts immediately. |
| 16 | 3 | 0 | 0 | Right resets its count, phase and pending bit. |
| 18 | 0 | 1 | 1 | Left wraps while acknowledge is high. A new request takes priority. |
| 19 | 0 | 1 | 0 | Acknowledge is still high and clears the request. |
| 24 | 3 | 0 | 1 | Right wraps eight enabled edges after reset. |

In **Inputs**, set `left_reset` to 1 at edge 13 and back to 0 at edge 14. Reset works even while paused. The left channel now restarts from phase 0 and wraps at edge 21. The right channel still wraps at edge 24.
