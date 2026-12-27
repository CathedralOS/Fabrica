# Blend two lake palettes

[Home](../../README.md) · [Board](board.fab) · [Color mixer](../../library/video/README.md#alpha-blending) · [Lake cartridge](../framebuffer/lake.omg)

This circuit draws the same landscape in daylight on the left and at dusk on the right. It mixes the two palettes across a 32-dot band. Six multipliers compute the red, green and blue contributions on every clock.

![The two lake palettes on the LCD with a waveform showing the blend weights meeting at eight.](display.png)

## Move the transition

Run `make demo` and open **build/blend.html**. Choose **Live mode** and **Run** with the clock on **Fast**. The first picture fills one scanline at a time.

- Hold **A** for more dusk or **D** for more daylight. The transition moves eight dots per frame. Hold both to stop moving.
- Hold **X** to add both layers at full strength. Bright channels stop at white. Release the key to return to the previous mix.
- Toggle **reset** on and off to center the transition and restart the scan.

The board samples the controls at the end of line 227. A press and release within a single scan can go unnoticed. The center ranges from −16 to 256 so the entire display can use either palette. The nine-bit `position` register stores the center plus 16.

## Trace one pixel

Open **build/blend_frame.html** to see the completed first frame. The circuit sampled **right** on edge 280895, moving the center from 120 to 128. Press **End**, click the first row of the picture at column 128 and choose **Before edge**. You can also break on `alpha` equal to `0x0808` before the edge, then advance three edges to the sampling pulse.

At edge **281411**, `lcd.dot` is 128 and `lcd.pixel` is high. The circuit uses one image index to look up both palette entries. Day is `0x5966`, dusk is `0x1821` and both coefficients are 8. Each channel adds its two products before discarding the low four bits.

| Channel | Day × 8 | Dusk × 8 | Total | Output |
| --- | ---: | ---: | ---: | ---: |
| Red | 6 × 8 | 1 × 8 | 56 | 3 |
| Green | 11 × 8 | 1 × 8 | 96 | 6 |
| Blue | 22 × 8 | 6 × 8 | 224 | 14 |

The packed BGR555 result is **`0x38C3`**. Expand **mix → green** in Signals to see why dividing each product separately would lose a level of green.

## Hardware scope

The board uses [GBA LCD timing](../../library/video/gba_lcd.fab) and the GBA `BLDALPHA` coefficient layout. It supplies the two colors and the weights directly. Layer priority, window masks and memory-mapped display registers are outside this example.

The [cartridge](../framebuffer/lake.rom) stores the image with a stride of 256 bytes. The board reads the unshifted image at `256 × line + dot` and looks up each index in the palette pages at `FC00`–`FFFF`. The [framebuffer board](../framebuffer/README.md) uses the same cartridge with an animated reflection and a video RAM write port.
