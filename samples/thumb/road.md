# Draw a road two lines ahead of the LCD

[Board](board.fab) · [Thumb program](road.omg) · [Cartridge](road.rom) · [Display status](../../library/video/README.md#display-status-and-interrupt-requests) · [Interrupts](../../library/bus/README.md#gba-interrupt-registers)

Run `make demo` and open **build/road.html**. Choose **Live mode** and **Run**. Leave the clock on **Fast**. The CPU paints the first picture with the display disabled. On the next scan the LCD starts sampling video RAM.

- Hold **D** to move right. Release to move back to the left lane.
- Hold **X** for boost. The exhaust lights up and the road markings advance three steps per frame.
- Hold both to boost in the right lane. The program checks the keys once per frame, so keep them down until you see the change. The on-screen **Right** and **Button A** switches also work.

![The first visible scan. The next VBlank will let the CPU read the keys and change lanes.](road.png)

## Follow the keypad read

Open **build/road_frame.html** to start with the completed picture. The recording includes both keys going down at edge 478014. Pin `screen.vblank`, `lcd.requests`, `irq.pending`, `irq.line`, `keys` and `cpu.r7`.

| Edge | What happens |
| ---: | --- |
| 478015 | Before the edge, `lcd.requests` is 1. After the edge, the LCD enters line 160, IF bit 0 is set and the interrupt line rises. |
| 478016 | `LDRB` reads 1 at `04000202`. |
| 478020 | `STRB` acknowledges VBlank. IF and the interrupt line clear. |
| 478027 | The processor reads `03EE` on the keypad bus. The low byte has bits 0 and 4 clear. |
| 478031 | Register r7 advances from phase 1 to phase 4. The program selects the boost sprite and the right lane for the next sweep. |

The recorded interval ends before the next sweep. Use **build/road.html** for continuous execution.

## How each line gets drawn

The CPU copies 64 rows of [sky and mountains](road_art.omg) once. It then programs DISPSTAT with `3E28`, selecting line 62 and enabling line-match and VBlank requests. It enables all three LCD sources in IE, sets IME and polls IF.

1. When the LCD reaches line 62, the CPU acknowledges the match and writes `38` to the low byte of DISPSTAT. This enables HBlank requests and preserves the compare target.
2. HBlank starts at clock 1006 of each line. The processor acknowledges the request and reads VCOUNT. On lines 62 through 157 it draws rows 64 through 159, respectively.
3. The program expands seven horizontal runs into 240 pixels with paired stores. On rows 120 through 151 it overlays the [car](car.omg), skipping transparent pixels.
4. After the last row the CPU disables HBlank requests with a low byte write of `28`. At VBlank it acknowledges IF bit 0, enables mode 3 with BG2 and reads the keys for the next sweep.

The program has 1,232 board clocks between HBlank requests. Each row must finish before the next request to keep up. A long bus stall can miss that deadline. IF has one bit per source, so repeated events can coalesce. The board uses simplified instruction and bus timing. It exposes the IRQ line but does not enter an ARM exception handler.

## Inspect a delayed store

The [SystemVerilog comparison](../../tests/rtl/compare.py) holds the first HBlank acknowledgement from edge 77394 through 77402. To see that interval, run the following command from the repository root.

```sh
build/omega-program trace samples/thumb/board.fab --rom samples/thumb/road.rom \
  --from 76376 --edges 78048 --set 77394 stall 1 --set 77403 stall 0 \
  --playback source/distribution/viewer/index.html > build/road_bus.html
```

Look for IF bit 2 at edge 76383 and bit 1 at edge 77389. While `stall` is asserted, `irq.pending` holds 2 and `commit` stays low. The CPU completes its store on edge 77403. In RAM, choose `screen.color` and address 15360 for the first pixel of row 64.

## Cartridge layout

`make cartridges` builds **build/road.rom** from the [Omega generator](road.omg). The 64 KiB image contains the following data.

| Byte range | Contents |
| --- | --- |
| `0000–012F` | Thumb instructions, alignment and a literal pool |
| `0400–7BFF` | 240 × 64 BGR555 pixels |
| `8000–DFFF` | 16 phases of 96 row descriptors. Each 16-byte record stores five run lengths in pixel pairs and four colors. The curbs and the two lanes reuse widths. |
| `E000–FFFF` | Normal and boost car images, each 48 × 32 pixels with a 128-byte row stride. A zero pixel leaves the road visible. |
