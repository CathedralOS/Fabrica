# Parallel Game of Life

[Home](../../README.md) · [Board](board.fab) · [Row circuit](row.fab) · [Live controls](../../source/distribution/viewer/README.md#live-mode)

This 956-signal circuit runs Conway’s Game of Life on a 16 × 16 grid. The edges wrap in both directions. A cell with three live neighbors becomes alive. With two neighbors it keeps its current state. With any other count it dies.

![The Life board and its 16 × 16 display at edge 15](board.png)

## Explore the circuit

Run `make demo` from the repository root and open **build/life.html**. Choose **Display** for a closer look. The initial pattern is a three-generation oscillator called a pulsar.

- At edge 15 the display holds the first complete picture, with 48 lit cells. On that same edge the grid registers advance to the next generation.
- At edge 31 the display holds 56 lit cells. At edge 47 it holds 72. The pause input keeps that generation on screen for a second scan.
- At edge 76 the reset input restores the original pattern and restarts the scan. The last row reaches display RAM at edge 92.

Choose **Board** and open `grid`. Each of the 16 row instances computes a new 16-bit value from the old values above, below and in the same row. Select `grid.r15.next` to inspect the bottom row, which also reads row 0. Switch between **Before edge** and **After edge** at the last write of a scan to see how the grid changes while the display keeps the picture just drawn.

## Write a row

Choose **Live mode**, set the live rate to **64 Hz** and press **Run**. This produces four generations per second. Set `pause` to 1 to freeze evolution while the display keeps scanning. Set `row` to 0 and `pattern` to `0x8001`, then switch `write` on and off. The two end cells of the top row light up. They are neighbors across the left and right edges.

Set `pause` to 0 to resume. A write replaces the selected row at every edge while enabled. It takes priority over evolution for that row. Reset takes priority over both. Choose **Back to recording** to leave the live run.

## How the hardware works

Each bit in a row word represents one column. Rotations align the neighboring columns. The [row circuit](row.fab) adds the bits above, below and on either side using independent carry signals for each column. Exactly one carry of weight two means the cell has two or three neighbors. The remaining low bit distinguishes those two cases.

The [board](board.fab) writes one old row to RAM per edge. All 16 row registers advance together when the scan reaches row 15. A separate [cell-by-cell test](../../tests/life.mjs) checks the parallel logic, wraparound, display writes and input priorities.

```sh
build/omega-program trace samples/life/board.fab --edges 96 \
  --set 32 pause 1 --set 48 pause 0 --set 76 reset 1 --set 77 reset 0 \
  --framebuffer screen 16 16 > build/life.ftrace
```
