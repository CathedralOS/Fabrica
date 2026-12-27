# Two Thumb cores in lockstep

[Home](../../README.md) · [Board](board.fab) · [Thumb processor](../../library/processors/README.md#thumb) · [Circuit format](../../wiki/design/artifact.md#binary-layout)

Two processors count together. Each store adds a sample to a 16-word history buffer. Before accepting a store, the board checks both program counters, both store requests and the address and data of the pending write. A disagreement blocks the write on that very clock.

Run `make demo` and open **build/lockstep.html**. Pause at edge 16. The primary core wants to write 4, while the shadow core wants to write 3. Choose **RAM** and inspect `history`. Slots 0–2 contain 1, 2 and 3. Slot 3 is still zero.

![The two processors disagree at edge 16 and the failed bit is set.](board.png)

## Follow the mismatch

Pin `primary.r0`, `shadow.r0`, `inject`, `mismatch`, `write` and `failed`. The two rows of lights show the low 16 bits of each counter, with the shadow core on top.

| Edges | What happens |
| ---: | --- |
| 5–7 | Both cores offer 2. An external stall holds the store. |
| 8 | The store completes once. |
| 12 | Both cores write 3 to slot 2. |
| 15 | The board changes the shadow core's increment from one to zero. After the edge the counters differ. |
| 16 | Before the edge, `mismatch` is high and `write` is low. Switch to **After edge** to see `failed` latch. |
| 17–19 | Both cores wait at the rejected store. |
| 20 | Reset clears the latch and both counters. Previously accepted samples remain in RAM. |
| 22 | Both cores write 1 to slot 0. |

To run without a mismatch, choose **Live mode** and leave **inject** off. To repeat the failure, turn **inject** on through the next increment. Turn it off and pulse **reset** to resume counting.

## Circuit

The two [Thumb instances](board.fab) share a four-instruction loop. A multiplexer selects the instruction using bits 1 and 2 of the primary program counter.

| Offset | Instruction | Effect |
| ---: | --- | --- |
| `0` | `ADDS r0,#1` | Increment the counter. Injection substitutes `ADDS r0,#0` in the shadow core. |
| `2` | `STRH r0,[r1]` | Write one halfword if the cores agree and the bus is ready. |
| `4` | `ADDS r1,#2` | Advance to the next slot. The RAM uses address bits 1–4, so the slot wraps after 15. |
| `6` | `B 0` | Branch back to the increment. |

The checker covers the signals used by this loop. A shared fault that changes both computations identically can pass undetected. The 1,529-signal circuit uses FAB4. The full register files and internal signals remain available for inspection.
