# CPU-controlled scrolling

[Home](../../README.md) · [Board](board.fab) · [Cartridge program](program.omg) · [Artwork](art.omg) · [Bus address map](../../library/bus/README.md#address-map)

This 203-signal board runs a cartridge program on [Cpu8](../../library/processors/README.md). Each frame the program reads the controller, updates two scrolling registers and chooses a daytime or nighttime scene. The [display controller](../../library/video/scan.fab) reads the selected picture from the same cartridge and writes 256 bytes into display RAM.

![Live display showing the lighthouse at night with X held and the CPU polling the frame register](display.png)

## Try it

Run `make demo` from the repository root and open **build/scrolling.html**. At the first complete picture, choose **Display**, **Live mode** and **Run**. Leave the rate at 8,192 Hz for up to 32 scans per second. Click a button to keep it pressed, or hold a key while the viewer has focus.

| Keys | Effect |
| --- | --- |
| **A**, **D** | Pan the view left or right by one pixel per frame. |
| **W**, **S** | Pan up or down. Both axes wrap. |
| **X** | Show the night scene. Release to return to daylight. |

Opposite directions cancel. You can pan diagonally and hold **X** at the same time. The program samples the inputs once per frame, so a very short press can fall between samples. Changes appear as the next frame is drawn. To restart, switch **reset** on and off with the clock running.

## Follow a button press

Choose **Back to recording**. Use the filter to find the named signals and switch between **Before edge** and **After edge**. In the recorded run the right input goes high at edge 256.

| Edge | What to inspect |
| ---: | --- |
| 255 | The last byte of the first picture reaches `screen`. The frame flag `io.pending` rises. |
| 259 | The CPU stores to `0xF4` to clear the flag. |
| 261–262 | A load from `0xF3` samples the buttons, then puts `0x02` in `cpu.a`. |
| 264 | The program saves the button byte in work RAM at address zero. |
| 277 | A store to `0xF0` changes `io.scroll_x` to 1. The current scan still uses `scan.active_x = 0`. |
| 511 | The scanner finishes the old picture and samples the new offset. |
| 767 | The first shifted picture is complete. The next scan starts with page 2 selected. |
| 1023 | The whole night picture is visible. |

Button bits 0 through 4 are left, right, up, down and action. The CPU reads a single snapshot so a change halfway through its instructions cannot mix two controller states. The separate processor branch input stays low.

## Change the cartridge

The 64 KiB cartridge has 256 pages of 256 bytes. Page 0 holds code, including the [controller routine](../common/controller.omg) shared with the [sprite board](../sprites/README.md). Pages 1 and 2 hold 64 × 32 pictures. The remaining pages are zero. Edit the `#` and `.` pixels in [art.omg](art.omg) or the instructions in [program.omg](program.omg). Run `make cartridges`, then use **Load ROM** in recording mode to select **build/scrolling.rom**.

To capture the first complete night picture with no movement, hold action from the start.

```sh
build/omega-program trace samples/scrolling/board.fab \\
  --rom samples/scrolling/program.rom --edges 768 \\
  --set 0 action 1 --framebuffer screen 64 32 > build/night.ftrace
```

The [board test](../../tests/scrolling.mjs) checks every button combination, every CPU store and both execution phases. The [browser test](../../tests/scrolling.cjs) reads pixels directly from the canvas after keyboard input.
