# Test the keypad

[Board](board.fab) · [Thumb program](keypad.omg) · [Cartridge](keypad.rom) · [Keypad registers](../../library/bus/README.md#gba-keypad) · [Interrupts](../../library/bus/README.md#gba-interrupt-registers)

Run `make demo` and open **build/keypad.html**. Choose **Live mode**, leave the clock on **Fast** and press **Run**. The screen starts black while the program draws the panel. Each button lights up on the LCD when you hold its key.

Hold **X** and tap **Z**. The counter advances to 01 when both buttons are down. Holding both leaves it at 01. Release either button and press it again to advance to 02. Try adding a direction or shoulder button. It lights up without affecting the count.

![The LCD shows A, B, Right and L held and one counted press. The second interrupt is about to arrive.](keypad.png)

## Controls

Click an on-screen button to latch it. Click again to release it. Holding a keyboard key temporarily overrides its latch.

| Button | Keyboard | Circuit input | KEYINPUT bit |
| --- | --- | --- | --- |
| A | X | `action` | 0 |
| B | Z | `button_b` | 1 |
| Select | C | `button_select` | 2 |
| Start | V | `button_start` | 3 |
| Right | D | `right` | 4 |
| Left | A | `left` | 5 |
| Up | W | `up` | 6 |
| Down | S | `down` | 7 |
| R | E | `shoulder_r` | 8 |
| L | Q | `shoulder_l` | 9 |

The circuit inputs go high when pressed. KEYINPUT at `04000130` inverts them, so all buttons released reads `03FF`. The cartridge writes `C003` to KEYCNT at `04000132` to request an interrupt when both A and B are held. It also enables bit 12 in IE and sets IME.

## Follow a press through the bus

Open **build/keypad_frame.html**. Press **B** to set a breakpoint on `keypad.request`, choose **Before edge** and **Rises**, then press **]**. Step through the recording with the arrow keys. Compare the values before and after each edge.

| Edge | What to look for |
| --- | --- |
| 478015 | A, Right and L are down. B was released after the LCD scanned it, so it is still lit in the displayed picture. `keys` reads `01EE`. |
| 478016 | B goes down again. `keys` reads `01EC` and `keypad.request` pulses. After the edge, `irq.pending` is `1000` and `irq.line` is high. |
| 478035–478040 | The processor tries to store `10` to the high byte of IF at `04000203`. With `stall` high, `commit` stays low and the interrupt remains pending. |
| 478041 | The bus accepts the store. Writing one to bit 12 clears that flag. The line falls even though A and B are still held. |
| 478042 | `cpu.r7` advances from 1 to 2. The new digits appear on the next scan, beyond the recording. |

The Thumb program polls IF. The core does not enter an ARM exception handler. A single pending bit can combine several presses if the program is still drawing or the bus is stalled. The counter shows acknowledgements modulo 100.

## How the program draws

The [Omega generator](keypad.omg) builds a 64 KiB ROM using [the panel artwork](keypad_art.omg) and a [shared font](font.omg). Run `make cartridges` to rebuild **build/keypad.rom**.

| Byte offset | Contents |
| --- | --- |
| `0000` | Thumb instructions and literal pool |
| `0100` | Two seven-segment masks packed into one halfword for each count from 00 through 99 |
| `0200` | Unlit panel as pairs of run length and BGR555 color, ending with a zero length |
| `8000` | 24 halfword offsets from the ROM base, one per button or digit segment |
| `8040` | Lists of spans. Each span has four halfwords giving the first pixel index, length, off color and on color. A zero length ends each list. |

At startup the CPU expands the panel into video RAM, waits for line 160 and enables mode 3 with BG2. Each pass through the loop combines ten pressed bits with fourteen digit segments. XOR with the previous value in `r8` picks just the spans to repaint. The LCD samples that memory as it scans, so a button can change in RAM before the visible picture catches up.
