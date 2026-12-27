# A 240 × 160 color framebuffer

[Home](../../README.md) · [Board](board.fab) · [Framebuffer component](../../library/video/framebuffer.fab) · [Cartridge generator](lake.omg)

The lake uses one 15-bit video RAM word per pixel. The display reads each word on a fixed schedule. The picture on the panel and the contents of memory can be a frame apart.

![A mountain lake on the 240 × 160 display, with the selected color word and the timing signals for the first six pixels.](display.png)

## Watch a redraw

Run `make demo` and open **build/framebuffer.html**. Choose **Live mode** and **Run**. The board writes the first picture while the LCD scans it. Each later redraw takes place during vertical blanking. Watch the reflection move independently of the sky.

- Toggle **dusk** to change the palette on the next redraw.
- Toggle **pause** to skip new redraws. A fill already underway finishes. The LCD continues scanning the same words.
- Assert **reset** to stop writing and return the display counters to zero. Release it to start another fill with the selected palette and the first wave position. Reset leaves the contents of video RAM intact.

Try a **Before edge** breakpoint on `screen.vblank` rising. The display has just finished its last visible line. On this edge the board samples the palette switch and advances the wave position unless paused. Step once to inspect the first write.

## Compare video RAM with the panel

Open **build/framebuffer_frame.html**. Its recording starts at edge 280896 with a complete daylight scene. The dusk palette has already been applied to the image in video RAM.

1. Choose **RAM** and enter address `38399` to inspect the bottom-right pixel of the new scene. The full bank has 65,536 addresses. Addresses 38400–65535 are outside the visible picture.
2. Choose **Display** and press **End**. The first line shows the dusk sky. All other rows still show the previous frame.
3. Select a pixel on that first line. The viewer jumps to the clock when the panel sampled `screen.color`. Select a pixel farther down and the viewer reports that its last sample predates the recording.

**Save trace** preserves both images. The [Omega Wire segment](../../wiki/design/trace.md#omega-wire-records) contains 16 RAM blocks and 10 display blocks before the first visible edge. The last display block holds 1,536 pixels.

## Timing

The board uses [Game Boy Advance scan timing](../gba_lcd/README.md#timing). The renderer and cartridge layout are specific to this example.

| Edge | Operation |
| ---: | --- |
| 0 | Write the first pixel to address zero. The synchronous read returns the old word. |
| 3 | The LCD samples the first color. Three more clocks have elapsed since the write. |
| 38399 | Commit the last word of the first picture. The writer stops until vertical blanking. |
| 196847 | The LCD samples the bottom-right pixel. |
| 197120 | Vertical blanking starts. The recording drives `dusk` high. |
| 197121–235520 | Fill addresses 0–38399 with the new picture, one word per edge. |
| 280899 | The panel samples the first pixel of the next picture. |

Each RAM read uses address `240 × line + dot`. The display holds this address for four clocks per visible dot. Its registered read output supplies the panel on the fourth clock. The write port uses a separate counter.

## Cartridge layout

Run `make cartridges` to build **build/lake.rom**. The [64 KiB cartridge](lake.rom) has 256 pages of 256 bytes each.

| Pages in hex | Contents |
| --- | --- |
| `00–9F` | One row of palette indices per page. The extra 16 columns allow horizontal movement without crossing a row boundary. |
| `C0–CF` | Sixteen wave positions. The byte at the row number gives a horizontal offset from 0 to 15. The sky and mountains have zero offset. |
| `FC–FD` | Low and high bytes of the daylight palette. |
| `FE–FF` | Low and high bytes of the dusk palette. |

The writer reads the offset, fetches the shifted index and combines two palette bytes into a BGR555 word. The LCD reads only video RAM. The [tests](../../tests/framebuffer.mjs) independently reconstruct each displayed pixel from the cartridge and check the output across four frames.
