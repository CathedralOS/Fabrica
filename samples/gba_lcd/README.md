# Game Boy Advance LCD timing

[Home](../../README.md) · [Timing component](../../library/video/gba_lcd.fab) · [Monochrome board](board.fab) · [Color board](color.fab) · [Test card generator](chart.omg)

Two boards use Game Boy Advance scan timing to draw a 240 × 160 test card from the same ROM. One Fabrica edge advances the LCD by one CPU clock. The examples model scan timing and three display status signals. They use their own pixel sources. The GBA graphics modes, CPU, memory bus and interrupt handling are outside their scope.

## Run the color board

Run `make demo` and open **build/color.html**. Choose **Live mode** and **Run**. The scanner draws the card from the top down. The [color ramp](../../library/video/color_ramp.fab) advances eight positions at each frame boundary.

- Toggle **pause** to stop moving the colors. The scanner continues refreshing the panel.
- Toggle **invert** to exchange the bright and dark areas starting with the next frame.
- Toggle **hold** to suppress the pixel strobe. The existing picture stays on the display. Watch `lcd.dot`, `lcd.line` and `color` continue changing while `sample` stays low. Release **hold** to resume drawing at the current position.

The color board has no display RAM. The [raster display](../../wiki/design/trace.md#sampling-a-color-display) receives four signals. At the fourth clock of a visible dot, `sample` enables a write of `color` to position (`lcd.dot`, `lcd.line`). The display retains that pixel until another write reaches it. The monochrome board below instead accumulates 16 pixels per RAM word.

## Inspect a color pixel

Open **build/color_frame.html** to start with a completed frame. The recording covers the first three lines of the next scan. Press **End** and click a pixel in the top three rows. The viewer jumps to its last recorded write and selects the color signal **Before edge**.

![Color test card with the pixel strobe, coordinates and BGR555 data at edge 282267](color.png)

For example, pixel (34, 1) is sampled at edge 280896 + 1232 + 34 × 4 + 3 = **282267**. The new palette position is 42. The 15-bit value `0x015F` has red 31, green 10 and blue 0. Click the center of the card and the viewer reports that the write predates the recording. The saved display image still tells us its color.

Generate a live viewer from the repository root with

```sh
build/omega-program trace samples/gba_lcd/color.fab \
  --rom samples/gba_lcd/chart.rom --edges 1232 \
  --raster color lcd.dot lcd.line sample 240 160 \
  --viewer source/distribution/viewer/index.html > build/color.html
```

For the short recording, replace `--edges 1232` with `--from 280896 --edges 284592`, change `--viewer` to `--playback` and write to **build/color_frame.html**.

## Draw the test card live

Run `make demo` and open **build/gba_lcd_live.html**. This file contains the circuit, the test card ROM and a recording of the first scanline. Choose **Display**, then **Live mode**. Select **Fast** in the live clock menu and choose **Run**. The scanner draws the test card from the top down. The first frame uses the original image. The next frame uses inverted pixels because `invert` started high.

To stop after each frame, set a [breakpoint](../../source/distribution/viewer/README.md#signal-breakpoints) before starting the clock. Press **B** and choose `lcd.frame`, **Before edge**, **Rises**. Choose **Run** once per frame.

| Stop | Edge | Picture |
| --- | ---: | --- |
| First | 280895 | Original. The board has sampled the high switch for the second frame. |
| Second | 561791 | Inverted. Toggle `invert` off now. The board already sampled the switch on this edge. |
| Third | 842687 | Still inverted. The new switch value takes effect for the following frame. |
| Fourth | 1123583 | Original again. |

![The live clock paused at the second frame pulse with the test card inverted](live.png)

To stop on a particular row, enter its number in `compare` and set a breakpoint on `lcd.match` rising. For example, enter `80` to pause halfway down the visible display. The line comparison also works on hidden lines through 227. **Back to recording** returns to the original scanline.

## Follow the frame boundary

For a short recording with both scanlines ready to inspect, open **build/gba_lcd.html** and choose **Display**. The recording covers the last hidden scanline of one frame and the first visible line of the next. The test card is already in memory when the recording opens.

Press **B**, enter `lcd.frame`, select **Before edge** and **Rises**, then set the breakpoint. Press **]** to reach edge 280895. Switch to **After edge**. The scanner has returned to the top left and latched the inversion switch. The display still shows the previous picture.

![The test card at the last clock of line 227, with the frame pulse and inversion switch in the waveform](display.png)

Change the breakpoint to `write` rising **Before edge**. Press **]** to reach the first write at edge 280959. The upper left 16 pixels change together. Press **End** to see the entire top row inverted. The rest of the image is unchanged.

| Edge | What to inspect before the edge |
| ---: | --- |
| 279664 | Line 227 starts. `lcd.vblank` is already low, but the line is hidden. |
| 280670 | `lcd.hblank` rises on the hidden line. |
| 280895 | `lcd.frame` pulses for one clock and the board samples `invert`. |
| 280896 | Line zero, clock zero. `lcd.match` is high because `compare` is zero. |
| 280899 | `lcd.pixel` selects the first dot. |
| 280959 | `write` commits the first 16 dots to display RAM. |
| 281855 | The last visible dot completes word 14. |
| 281856 | Visible drawing ends. The horizontal status flag stays low for another 46 clocks. |
| 281902 | `lcd.hblank` rises. |
| 282127 | The final clock on line zero advances the scanner to line one. |

## Timing

Each line is 308 dots of four clocks each. The first 240 dots of lines 0–159 are visible. Lines 160–227 are hidden. A frame takes 1,232 × 228 = 280,896 clocks, about 59.73 frames per second at 16,777,216 Hz. The viewer steps through recorded clocks at its selected playback speed.

The [drawing intervals](https://gbadev.net/tonc/video.html#sec-blanks) and [DISPSTAT flags](https://problemkaputt.de/gbatek.htm#lcdiointerruptsandstatus) have different boundaries. Horizontal drawing ends after 960 clocks. The HBlank flag begins at clock 1006 on every line. VBlank is high only on lines 160–226. The third flag compares the line number with an eight-bit input, even during hidden lines.

The sample defines its own start and sampling convention. Power-on starts at line zero, clock zero. The fourth clock of each visible dot pulses `lcd.pixel`. A synchronous reset suppresses pixel and frame pulses, clears the packing registers, and returns the scanner to the origin. It leaves previously drawn words in RAM.

## Reproduce the live board

```sh
build/omega-program trace samples/gba_lcd/board.fab \
  --rom samples/gba_lcd/chart.rom --set 0 invert 1 --framebuffer screen 240 160 \
  --edges 1232 --viewer source/distribution/viewer/index.html > build/gba_lcd_live.html
```

## Reproduce the recording

From the repository root after `make`, run

```sh
build/omega-program trace samples/gba_lcd/board.fab \
  --rom samples/gba_lcd/chart.rom --set 0 invert 1 --framebuffer screen 240 160 \
  --edges 282128 --from 279664 \
  --playback source/distribution/viewer/index.html > build/gba_lcd.html
```

Omit `--playback` and its path to write the [Omega Wire segment](../../wiki/design/trace.md#save-a-segment) to a separate `.ftrace` file. The HTML wraps those same bytes. It supports inspection and saving. To change an input, rerun the command with a different `--set`.

Run `make cartridges` to regenerate **build/chart.rom** from [chart.omg](chart.omg). The image uses 32 bytes per line. The leftmost pixel is bit 7 of the first byte. Only the first 30 bytes reach the display. The circuit accumulates 16 pixels at a time and writes 15 words per line, filling 2,400 of the available 4,096 words. At the next frame boundary it resets the write address without clearing the previous image.
