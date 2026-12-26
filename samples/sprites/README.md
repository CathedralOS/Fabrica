# Hardware sprites and collisions

[Home](../../README.md) · [Board](board.fab) · [Video components](../../library/video/README.md) · [Cartridge program](program.omg) · [Artwork](art.omg)

Steer the ship through five diamonds. The top left squares fill as you collect them. Both the ship and the diamonds are 8 × 8 sprites. The circuit draws every pixel and detects contact. [Cpu8](../../library/processors/README.md) reads the result and advances to the next picture.

![The ship and first diamond above the lunar surface, with live keyboard controls and sprite signals](display.png)

## Play

Run `make demo` and open **build/sprites.html**. Choose **Display**, **Live mode** and **Run**.

- Hold **W**, **A**, **S** or **D** to move. Combine directions for diagonal movement. The screen wraps on both axes.
- Hold **D** briefly for the first diamond. Follow the next diamond when it appears. The ship moves one pixel per completed frame. Select a lower live rate for finer control.
- After five pickups, the screen reads **CLEAR**. Hold **X** briefly to reset and release to redraw the starting scene. You can also click the **action** switch twice while the clock runs.

At the default 8,192 edges per second, a 256-byte scan takes about 31 milliseconds if the browser keeps up. Click a pixel to inspect the corresponding RAM write. Choose **Back to recording** to return to the first pickup.

## Inspect the first collision

The recording drives `right` at edge 256 and releases it at edge 768. Filter the signal list to find the names below. Use **Before edge** to see the byte going into RAM and **After edge** to see register changes.

| Edge | Observation |
| ---: | --- |
| 255 | The ship is at (8, 12). The first diamond is at (17, 12). |
| 511, 767 | `ship_x` advances to 9 and then 10 for the next scan. |
| 890, 898 | `collision` goes high before each write. The shapes overlap in two rows. `contact.seen` remembers the first contact. |
| 1023 | The final byte commits. `hit` rises and stays high for the following scan. |
| 1057 | The processor has read 1 from `0xF5`. It writes 2 to `0xF2`, selecting the next page. |
| 1146, 1154 | The old sprites still overlap. `current` is low because the CPU has already requested the next page. |
| 1279 | `hit` clears, `score` becomes 1 and the next scan starts with the new diamond. |
| 1535 | The complete second picture is visible. |

The board adds a read-only port at `0xF5` to the [display bus](../../library/bus/README.md). It has the same one-edge read latency as RAM. The program uses the horizontal and vertical registers for ship movement. The background stays still. The score is the active page number minus one.

## Change the cartridge

The cartridge has 256 pages of 256 bytes each. Edit [art.omg](art.omg) to redraw a sprite or [program.omg](program.omg) to change the route. Run `make cartridges` and choose **Load ROM** in recording mode to try **build/sprites.rom**.

| Page | Data |
| --- | --- |
| 0 | Cpu8 code. The [shared controller routine](../common/controller.omg) occupies bytes 0–79. The collision check begins at byte 80. |
| 1–5 | Starfield and progress meter for each pickup |
| 6 | Completion picture, with both sprites disabled |
| 7 | Ship shape at bytes 0–7, ship ink at 8–15, diamond shape at 16–23 and diamond ink at 24–31. Coordinates are at offsets `32 + page` and `40 + page` for pages 1–5. |
| 8–255 | Zero |

In each sprite drawing, `.` leaves the background visible, `-` paints black and `#` lights a pixel. See the [video guide](../../library/video/README.md#position-an-8--8-sprite) for the mask and ink rules. The [playthrough test](../../tests/sprites.mjs) compares each byte of display RAM with an independent pixel calculation from startup through completion and restart.
