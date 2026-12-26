# Single-digit stopwatch

[Home](../../README.md) · [Board source](board.fab) · [Timing library](../../library/timing/) · [Clock edge rules](../../wiki/design/simulation.md#one-clock-edge)

The stopwatch counts from 0 to 9 on a 3 × 5 display. Each count takes two enabled clock edges. The viewer's playback speed only changes how fast you see those edges.

![Stopwatch circuit and its single-digit display](board.png)

## Try it

From the repository root, run `make demo` and open `build/stopwatch.html`. To change the button timings, rerun the underlying command with different edges.

```sh
build/omega-program trace samples/stopwatch/board.fab --edges 30 \
  --set 0 start 1 --set 1 start 0 \
  --set 7 pause 1 --set 8 pause 0 \
  --set 11 start 1 --set 12 start 0 \
  --set 27 reset 1 --set 28 reset 0 \
  --panel display_pixels 3 5 \
  --viewer source/distribution/viewer/index.html > build/stopwatch.html
```

Step through the recording and watch `running`, `divider.phase` and `digit` in the **After** phase.

| Edge | Display | What happened |
| ---: | ---: | --- |
| 0 | 0 | Start latches the running state and advances the prescaler by half a count. |
| 1 | 1 | The second enabled edge completes the first count. |
| 7–10 | 3 | Pause holds the count with one half-step already complete. |
| 11 | 4 | Start resumes from that half-step. |
| 21 | 9 | The counter reaches its last digit. |
| 23 | 0 | The counter wraps and keeps running. |
| 25 | 1 | The next count appears. |
| 27 | 0 | Reset stops the watch and clears both the digit and the prescaler. |

At edge 7, change `pause` to 0 in **Inputs**. The display advances to 4 on that edge. Restore the recording to try other edits. If more than one button is high, reset takes priority, followed by pause, then start.

## How the board works

The [dual timer](../dual_timer/) uses a two-bit counter. Here the board reuses the same [Prescaler](../../library/timing/prescaler.fab) directly and supplies a decimal counter. The control signals drive the prescaler through `next_running` so a button takes effect on the very edge that samples it.

The local `Digit` component selects one of ten bitmaps using the four bits of `digit`. Each bitmap contains five rows of three pixels, starting at the top left. For example, the number 4 uses `101 101 111 001 001`, stored as the decimal constant `23497`. Follow `display_pixels` to `display.pixels` in the signal list to see how the selection works.
