"""Compare every exported signal with Fabrica's trace on both sides of each edge."""

import argparse
from io import BytesIO
from pathlib import Path
from struct import iter_unpack
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[2]


def uint(stream):
    value = 0
    for shift in range(0, 64, 7):
        byte = stream.read(1)
        if not byte:
            raise ValueError("truncated varuint")
        value |= (byte[0] & 127) << shift
        if byte[0] < 128:
            if value >= 2**64 or (shift and byte[0] == 0):
                break
            return value
    raise ValueError("invalid varuint")


def blob(stream):
    size = uint(stream)
    if size > len(stream.getbuffer()) - stream.tell():
        raise ValueError("truncated blob")
    return stream.read(size)


def record(stream, *fields):
    """Read one framed CompactBinary record with the expected field order."""
    body = BytesIO(blob(stream))
    if uint(body) != 0:
        raise ValueError("unsupported wire era")
    result = []
    for tag, read in enumerate(fields):
        if uint(body) != tag:
            raise ValueError(f"expected field {tag}")
        result.append(read(body))
    if body.read(1):
        raise ValueError("trailing bytes in record")
    return result


def read_trace(data, count, first=0):
    stream = BytesIO(data)
    if stream.read(4) != (b"FTR2" if first else b"FTR1"):
        raise ValueError("unexpected trace version")
    circuit, edges, _, _, _ = record(stream, blob, uint, uint, uint, uint)
    size = int.from_bytes(circuit[4:8], "little")
    large = size > 1024
    versions = (b"FAB1", b"FAB2") if size <= 256 else (b"FAB3",)
    if large:
        versions = (b"FAB4",)
    if edges != count - first or circuit[:4] not in versions:
        raise ValueError("unexpected trace header")
    if not 1 <= size <= 4096 or len(circuit) != 8 + (48 if large else 44) * size:
        raise ValueError("invalid circuit size")
    nodes, ports = [], []
    layout = "<BBB1xHH8x32s" if large else "<BBBBB2xB4x32s"
    for length, kind, width, read, write, *extra, name in iter_unpack(layout, circuit[8:]):
        nodes.append((name[:length].decode("ascii"), width, kind == 1))
        if kind == 18:
            # FAB3 packs the high two bits of each index into byte 7.
            if circuit[:4] == b"FAB3":
                read |= (extra[0] & 3) << 8
                write |= ((extra[0] >> 2) & 3) << 8
            ports.append((read, write))
    if first:
        # The RTL clocks the whole prefix itself. Consume the FTR2
        # predecessor and RAM snapshot without loading them into the DUT.
        previous, _, _ = record(stream, uint, blob, blob)
        if previous != first - 1:
            raise ValueError("wrong trace predecessor")
        depth = 0
        for addr, write in ports:
            if (addr >= size or write >= size or not 1 <= nodes[addr][1] <= 16
                    or nodes[addr][1] != nodes[write][1]):
                raise ValueError("invalid RAM address width")
            depth += 1 << nodes[addr][1]
        if depth > 262144:
            raise ValueError("invalid combined RAM depth")
        for offset in range(0, max(1, depth), 4096):
            values = BytesIO(record(stream, blob)[0])
            for _ in range(min(4096, depth - offset)):
                uint(values)
            if values.read(1):
                raise ValueError("oversized RAM snapshot block")
    rows = []
    for tick in range(first, count):
        index, before, after = record(stream, uint, blob, blob)
        if index != tick:
            raise ValueError(f"expected edge {tick}, saw {index}")
        for packed in (before, after):
            values = BytesIO(packed)
            rows.append([uint(values) for _ in nodes])
            if values.read(1):
                raise ValueError("too many signal values")
    if stream.read(1):
        raise ValueError("trailing trace data")
    return nodes, rows


def testbench(nodes, media, count, events, first=0):
    lines = [
        "module differential;",
        "  logic clk = 0;",
    ]
    if len(media) > 256:
        lines.append(f"  logic [7:0] media [0:{len(media)-1}];")
    elif media:
        bits = 8 * len(media)
        lines.append(f"  logic [{bits-1}:0] media = {bits}'h{media[::-1].hex()};")
    inputs = {}
    for i, (name, width, is_input) in enumerate(nodes):
        lines.append(f"  wire [{width-1}:0] n_{i};")
        if is_input:
            lines.append(f"  logic [{width-1}:0] in_{i} = 0;")
            inputs[name] = (i, width)
    lines += ["  fabrica board (.*);", "  initial begin"]
    if len(media) > 256:
        lines.append('    $readmemh("media.hex", media);')
    lines.append(f"    for (int tick = 0; tick < {count}; ++tick) begin")
    for tick, name, value in events:
        i, width = inputs[name]
        lines.append(f"      if (tick == {tick}) in_{i} = {width}'d{value};")
    # Bound each formatted write independently of the board's signal count.
    # Suppress only the printout. The delays and clock transitions also
    # apply to all edges before the comparison window.
    sample = ["      #1;", f"      if (tick >= {first}) begin", '        $write("sample");']
    for start in range(0, len(nodes), 64):
        ports = range(start, min(start + 64, len(nodes)))
        fmt = " %0d" * len(ports)
        nets = ", ".join(f"n_{i}" for i in ports)
        sample.append(f'        $write("{fmt}", {nets});')
    sample += ['        $display("");', "      end"]
    lines += sample + ["      clk = 1;"] + sample
    lines += ["      clk = 0;", "    end", "    $finish;", "  end", "endmodule"]
    return "\n".join(lines) + "\n"


def compare(tools, source, rom, count, events, *, first=0):
    case = source.relative_to(ROOT)
    args = [tools.fabrica, "trace", source, "--edges", str(count)]
    if first:
        args.extend(["--from", str(first)])
    if rom is not None:
        args.extend(["--rom", rom])
    for tick, name, value in events:
        args.extend(["--set", str(tick), name, str(value)])
    nodes, expected_rows = read_trace(subprocess.check_output(args), count, first)
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        design = work / "fabrica.sv"
        bench = work / "differential.sv"
        design.write_bytes(subprocess.check_output([tools.fabrica, "verilog", source]))
        media = rom.read_bytes() if rom else b""
        if len(media) > 256:
            (work / "media.hex").write_text(media.hex("\n") + "\n")
        bench.write_text(testbench(nodes, media, count, events, first))
        subprocess.run(
            [tools.verilator, "--binary", "--timing", "--top-module", "differential",
             design, bench], cwd=work, check=True, stdout=subprocess.DEVNULL,
        )
        result = subprocess.check_output([work / "obj_dir/Vdifferential"], cwd=work, text=True)
    rows = [line.split()[1:] for line in result.splitlines() if line.startswith("sample ")]
    if len(rows) != len(expected_rows):
        raise SystemExit(f"{case} incomplete trace")
    for i, expected in enumerate(expected_rows):
        for (name, _, _), want, value in zip(nodes, expected, rows[i], strict=True):
            if int(value) != want:
                phase = "after" if i % 2 else "before"
                raise SystemExit(
                    f"{case} {phase} edge {first + i // 2}, {name} "
                    f"expected {want}, saw {value}"
                )
    print(f"{case} matched {len(nodes)} signals before and after edges {first}..{count - 1}")


def large_cartridge(tools):
    # Both bytes of the address influence the data, exposing address truncation.
    with tempfile.TemporaryDirectory() as tmp:
        source = ROOT / "tests/rtl/two_ports.fab"
        rom = Path(tmp) / "large.rom"
        rom.write_bytes(bytes((i + 37 * (i >> 8)) & 255 for i in range(65536)))
        addresses = [0, 256, 65535, 256, 32768, 255, 0, 65535]
        events = [(0, "enable", 1), (2, "slot", 1), (3, "slot", 0),
                  (4, "enable", 0), (5, "slot", 1)]
        events.extend((tick, "address", value) for tick, value in enumerate(addresses))
        compare(tools, source, rom, len(addresses), events)


def thumb_core(tools):
    # With ready held low, ALU instructions must still retire. Seed
    # r3 = 0x80000001 and vary the register shift count around 32.
    program = [0x2301, 0x07DB, 0x3301]
    for op in range(16):
        for count in ([0, 1, 31, 32, 33, 64, 255, 256] if op in (2, 3, 4, 7) else [3]):
            if count == 256:
                program.extend([0x2101, 0x0209])
            else:
                program.append(0x2100 | count)
            # Copy r3 to r0, then operate on r0 and r1.
            program.extend([0x0018, 0x4008 | (op << 6)])
    # INT_MAX plus carry, then borrow back across the signed boundary.
    program.extend([0x2001, 0x07C0, 0x3801, 0x4150, 0x4190])
    # Save the outer link, call backwards, return twice, then read PC,
    # write SP and update the flags with a high-register comparison.
    program.extend([
        0xF000, 0xF80E, 0x46F0, 0xF7FF, 0xFFFA, 0x4770, 0x4740,
        0x46F9, 0x46CD, 0x44C5, 0x45CD, 0x46EF,
    ])
    # A BX to an ARM address faults. The next call cannot change LR or PC.
    program.extend([0x2002, 0x4700, 0xF000, 0xF801])
    events = [(tick, "instruction", word) for tick, word in enumerate(program)]
    # Keep each recording below the 256-event drive limit.
    compare(tools, ROOT / "tests/thumb_unit.fab", None, len(program), events)

    # Each row drives one clock. Change the external instruction while
    # the high half is pending. Only the captured instruction can retire.
    bus = [
        # reset, instruction, ready, read_data
        (1, 0x0000, 0, 0),
        (0, 0x2104, 1, 0),       # r1 = 4
        (0, 0x4CFF, 0, 0),       # PC-relative LDR at a halfword boundary
        (0, 0x4CFF, 1, 0x5678),
        (0, 0xDE00, 0, 0xFFFF),
        (0, 0xDE00, 1, 0x1234),
        (0, 0x604C, 1, 0),       # STR r4,[r1,#4]
        (0, 0x2100, 0, 0),
        (0, 0x2100, 1, 0),
        (0, 0x504C, 1, 0),       # STR r4,[r1,r1]
        (0, 0x504C, 1, 0),
        (0, 0x5849, 1, 0xFFFC),  # LDR r1,[r1,r1]
        (0, 0x5849, 1, 0xFFFF),
        (0, 0x468D, 0, 0),       # MOV sp,r1
        (0, 0x9401, 1, 0),       # STR r4,[sp,#4] wraps to address zero
        (0, 0x9401, 1, 0),
        (0, 0x9AFF, 1, 0xBA98),  # LDR r2,[sp,#1020]
        (0, 0x9AFF, 1, 0xFEDC),
        (0, 0x6800, 1, 0xDEAD),  # reset during the load
        (1, 0x6800, 1, 0xBEEF),
        (0, 0x2002, 1, 0),
        (0, 0x6001, 1, 0),       # misaligned store faults before either write
        (1, 0x0000, 0, 0),
        (0, 0xB002, 0, 0),       # ADD sp,#8
        (0, 0xA1FF, 0, 0),       # ADD r1,pc,#1020
        (0, 0xAB01, 0, 0),       # ADD r3,sp,#4
        (0, 0xB081, 0, 0),       # SUB sp,#4
        (0, 0xF000, 0, 0),
        (0, 0xF802, 0, 0),
        (0, 0xB50A, 0, 0),       # PUSH {r1,r3,lr} crosses zero
        (0, 0xB50A, 1, 0),
        (0, 0xDE00, 0, 0),
        (0, 0xDE00, 1, 0),
        (0, 0xDE00, 1, 0),
        (0, 0xDE00, 1, 0),
        (0, 0xDE00, 1, 0),
        (0, 0xDE00, 1, 0),
        (0, 0xBD0A, 1, 0x1234),  # POP {r1,r3,pc}
        (0, 0xDE00, 1, 0x5678),
        (0, 0xDE00, 0, 0),
        (0, 0xDE00, 1, 0xABCD),
        (0, 0xDE00, 1, 0xEF01),
        (0, 0xDE00, 1, 0x001B),
        (0, 0xDE00, 0, 0),
        (0, 0xDE00, 1, 0x0800),
        (0, 0xB5FF, 1, 0),
        (1, 0xB5FF, 1, 0),       # reset before the first high half
        (0, 0xBC00, 1, 0),       # empty list
        (1, 0x0000, 1, 0),
        (0, 0x2102, 1, 0),
        (0, 0x468D, 1, 0),
        (0, 0xB501, 1, 0),       # unaligned SP
        (1, 0x0000, 1, 0),
        (0, 0x2104, 1, 0),
        (0, 0xC103, 1, 0),       # STMIA r1!,{r0,r1} stores updated base
        (0, 0xDE00, 1, 0),
        (0, 0xDE00, 0, 0),       # stall between registers
        (0, 0xDE00, 1, 0),
        (0, 0xDE00, 1, 0),
        (0, 0xC906, 1, 0x1234),  # LDMIA r1!,{r1,r2} keeps loaded base
        (0, 0xC906, 1, 0x1234),
        (0, 0xC906, 1, 0x5678),
        (0, 0xC906, 1, 0x5678),
        (0, 0xC905, 1, 0x5678),  # LDMIA r1!,{r0,r2} writes r2 and r1 together
        (0, 0xC905, 1, 0x5678),
        (0, 0xC905, 1, 0x1234),
        (0, 0xC905, 1, 0x1234),
        (1, 0x0000, 0, 0),
        (0, 0x20F0, 1, 0),
        (0, 0x2101, 1, 0),
        (0, 0x2280, 1, 0),
        (0, 0x5442, 0, 0),       # STRB r2,[r0,r1] high byte
        (0, 0x5442, 1, 0),
        (0, 0x5643, 0, 0x7FFF),  # LDRSB waits for the accepted sign bit
        (0, 0x5643, 1, 0x807F),
        (0, 0x5C44, 1, 0x807F),  # LDRB at the same odd address
        (0, 0x7003, 1, 0),       # STRB r3,[r0]
        (0, 0x7805, 1, 0xFF7F),  # LDRB r5,[r0]
        (0, 0x2102, 1, 0),
        (0, 0x5244, 1, 0),       # STRH r4,[r0,r1]
        (0, 0x5A46, 1, 0x8001),
        (0, 0x5E47, 1, 0x8001),  # LDRSH r7,[r0,r1]
        (0, 0x2101, 1, 0),
        (0, 0x5E47, 1, 0),       # misaligned signed halfword
    ]
    events = []
    for i, row in enumerate(bus):
        for j, name in enumerate(("reset", "instruction", "ready", "read_data")):
            if i == 0 or row[j] != bus[i - 1][j]:
                events.append((i, name, row[j]))
    compare(tools, ROOT / "tests/thumb_unit.fab", None, len(bus), events)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("fabrica")
    parser.add_argument("--verilator", default="verilator")
    tools = parser.parse_args()
    compare(tools, ROOT / "samples/flashlight/controller.fab", None, 18, [
        (0, "image", 33), (1, "power", 1), (6, "power", 0),
        (7, "image", 255), (8, "power", 1), (16, "power", 0),
    ])
    # Run one full GBA frame plus a line with all inputs held low.
    # Compare the last hidden scanline and the next frame's first visible one.
    lcd = ROOT / "samples/gba_lcd"
    compare(tools, lcd / "board.fab", lcd / "chart.rom", 282128, [], first=279664)
    compare(tools, lcd / "color.fab", lcd / "chart.rom", 282128, [], first=279664)
    # A raster interrupt, two frame handlers, one suppressed request,
    # and reset during the return sequence of the next raster handler.
    interrupts = ROOT / "samples/interrupts"
    compare(tools, interrupts / "board.fab", interrupts / "program.rom", 1024, [
        (256, "left", 1), (256, "action", 1),
        (443, "hide", 1), (444, "hide", 0),
        (512, "up", 1), (705, "reset", 1), (706, "reset", 0),
    ])
    # Move two pixels. The same two opaque rows overlap on consecutive
    # scans, but the CPU must advance the cartridge page exactly once.
    sprites = ROOT / "samples/sprites"
    compare(tools, sprites / "board.fab", sprites / "program.rom", 1536, [
        (256, "right", 1), (768, "right", 0),
    ])
    # Cross both map seams, show winter and sample a reset during scanout.
    tiles = ROOT / "samples/tiles"
    compare(tools, tiles / "board.fab", tiles / "program.rom", 1290, [
        (256, "left", 1), (256, "up", 1), (256, "action", 1),
        (512, "up", 0), (512, "action", 0), (768, "left", 0),
        (1010, "reset", 1), (1011, "reset", 0),
    ])
    # Both full maps, including the last 16-bit word of display RAM.
    compare(tools, tiles / "overview.fab", tiles / "program.rom", 8192, [(4095, "action", 1)])
    # Two CPU register updates, the first night scan and a mid-frame reset.
    scrolling = ROOT / "samples/scrolling"
    compare(tools, scrolling / "board.fab", scrolling / "program.rom", 1040, [
        (256, "left", 1), (256, "up", 1), (256, "action", 1),
        (512, "left", 0), (512, "right", 1), (512, "up", 0),
        (768, "action", 0), (1000, "reset", 1), (1002, "reset", 0),
    ])
    # Exercise high signal indices and cross-row wiring in a FAB3 circuit.
    compare(tools, ROOT / "samples/life/board.fab", None, 96, [
        (32, "pause", 1), (48, "pause", 0),
        (76, "reset", 1), (77, "reset", 0),
    ])
    large_cartridge(tools)
    # Draw frames 0, 255 and the start of 0 across the cartridge boundary.
    animation = ROOT / "samples/animation"
    compare(tools, animation / "board.fab", animation / "frames.rom", 520, [
        (0, "reverse", 1), (256, "reverse", 0),
        (0, "scroll_x", 1), (0, "scroll_y", 3),
        (256, "scroll_x", 63), (256, "scroll_y", 31),
        (512, "scroll_x", 8), (512, "scroll_y", 0),
    ])
    # Draw a cartridge image, then invert it through synchronous RAM loads.
    handheld = ROOT / "samples/handheld"
    compare(tools, handheld / "board.fab", handheld / "program.rom", 536, [
        (232, "button", 1), (244, "button", 0),
    ])
    # Pause one divider mid-cycle, reset the other and acknowledge a new
    # interrupt on the same edge that sets it.
    compare(tools, ROOT / "samples/dual_timer/board.fab", None, 26, [
        (0, "left_enable", 1), (3, "right_enable", 1),
        (8, "ack", 1), (9, "ack", 0),
        (11, "left_enable", 0), (14, "left_enable", 1),
        (16, "right_reset", 1), (17, "right_reset", 0),
        (18, "ack", 1), (20, "ack", 0),
    ])
    # Pause halfway through a count, resume, wrap from nine and reset.
    compare(tools, ROOT / "samples/stopwatch/board.fab", None, 30, [
        (0, "start", 1), (1, "start", 0),
        (7, "pause", 1), (8, "pause", 0),
        (11, "start", 1), (12, "start", 0),
        (27, "reset", 1), (28, "reset", 0),
    ])
    # Collide at the highest address, overwrite bank B, then switch addresses
    # and confirm that disabling writes leaves both independent banks intact.
    compare(tools, ROOT / "samples/ram/board.fab", None, 8, [
        (0, "bus_read", 15), (0, "bus_write", 15),
        (0, "bus_data", 0xA5), (0, "bus_enable", 1),
        (1, "bus_bank", 1), (1, "bus_data", 0x37),
        (2, "bus_data", 0x5A),
        (3, "bus_write", 0), (3, "bus_data", 0x42),
        (4, "bus_bank", 0), (4, "bus_read", 0), (4, "bus_data", 0x81),
        (5, "bus_enable", 0), (5, "bus_data", 0xFF),
        (6, "bus_bank", 1), (6, "bus_read", 15),
        (7, "bus_bank", 0), (7, "bus_read", 0),
    ])
    sample = ROOT / "samples/cartridge_boot"
    compare(tools, sample / "board.fab", sample / "program.rom", 30, [
        (0, "controls_reset", 1), (0, "controls_enable", 1),
        (1, "controls_reset", 0), (6, "controls_button", 1),
        (21, "controls_enable", 0), (24, "controls_enable", 1),
    ])
    with tempfile.TemporaryDirectory() as tmp:
        rom = Path(tmp) / "ramp.rom"
        rom.write_bytes(bytes(range(256)))
        counts = [0, 1, 2, 3, 4, 31, 32, 33, 2**31, 2**32 - 1]
        events = [(0, "small", 7), (1, "address", 1), (2, "address", 255)]
        events.extend((i, "module", n) for i, n in enumerate(counts))
        compare(tools, ROOT / "tests/rtl/operators.fab", rom, len(counts), events)

    # Check both palettes, six products and saturation across a frame latch.
    compare(tools, ROOT / "samples/blend/board.fab", ROOT / "samples/framebuffer/lake.rom",
            282128, [(280895, "action", 1), (280895, "left", 1)], first=279664)

    # Deny a pending write, reset mid-copy and complete the night bank
    # with more stalls while LCD fetches take priority on visible dots.
    dma = ROOT / "samples/dma"
    compare(tools, dma / "board.fab", dma / "scene.rom", 7000, [
        (2, "stall", 1), (9, "stall", 0),
        (25, "reset", 1), (26, "reset", 0), (26, "night", 1),
        (48, "night", 0), (57, "stall", 1), (113, "stall", 0),
    ])

    # Read the last word after a collision. Skip past the write to
    # exercise a segmented trace with a 64-block RAM snapshot.
    compare(tools, ROOT / "tests/rtl/large_ram.fab", None, 6, [
        (0, "data", 0x81234567), (0, "enable", 1), (1, "data", 0x80000000),
        (2, "enable", 0),
    ], first=1)
    framebuffer = ROOT / "samples/framebuffer"
    compare(tools, framebuffer / "board.fab", framebuffer / "lake.rom",
            38416, [], first=38368)

    # An injected increment error must prevent the write on the next edge.
    compare(tools, ROOT / "samples/lockstep/board.fab", None, 40, [
        (5, "stall", 1), (8, "stall", 0), (15, "inject", 1), (16, "inject", 0),
        (20, "reset", 1), (21, "reset", 0),
    ], first=4)
    thumb_core(tools)
    thumb_cartridge(tools)
    timer_cartridge(tools)
    display_interrupts(tools)
    keypad(tools)
    dma3(tools)
    timed_dma3(tools)


def timed_dma3(tools):
    # Reload the destination, drop a trigger during a stall and cancel
    # on the same edge as the next HBlank.
    events = [(0, "write", 1)]
    for i, value in enumerate([0x100, 0x800, 0x200, 0x600, 2, 0xe260]):
        events.extend([(i, "address", 0x040000d4 + 2 * i), (i, "data", value)])
    events.extend([
        (6, "write", 0), (6, "grant", 1), (6, "vstart", 1), (7, "vstart", 0),
        (7, "hstart", 1), (8, "hstart", 0), (8, "read", 0xabcd), (9, "grant", 0),
        (10, "hstart", 1), (11, "hstart", 0), (11, "grant", 1), (12, "read", 0x1234),
        (14, "hstart", 1), (15, "hstart", 0), (19, "write", 1), (19, "data", 0),
        (19, "hstart", 1), (20, "hstart", 0), (20, "write", 0), (21, "reset", 1),
    ])
    compare(tools, ROOT / "tests/gba_timed_dma3.fab", None, 22, events)

    # Watch HBlank on line 47 paint the first row and restart on line 48.
    thumb = ROOT / "samples/thumb"
    start = 280896 + 47 * 1232 + 1005
    compare(tools, thumb / "board.fab", thumb / "waterfall.rom", start + 1248, [
        (start + 1, "stall", 1), (start + 4, "stall", 0),
    ], first=start - 8)


def dma3(tools):
    # Two words. Deny the second read and last write, then reset during a new copy.
    events = [(0, "write", 1)]
    for i, value in enumerate([0xfff8, 0x800, 0x7ff8, 0x300, 2, 0xc400]):
        events.extend([(i, "address", 0x040000d4 + 2 * i), (i, "data", value)])
    events.extend([
        (6, "write", 0), (6, "grant", 1), (6, "read", 0x1111), (7, "grant", 0),
        (8, "grant", 1), (8, "read", 0x2222), (11, "read", 0x3333),
        (12, "read", 0x4444), (14, "grant", 0), (17, "grant", 1),
        (18, "write", 1), (19, "write", 0), (20, "reset", 1), (21, "reset", 0),
    ])
    compare(tools, ROOT / "tests/gba_dma3.fab", None, 22, events)

    # Hold the CPU through the entire last row. Stall its final pixel
    # and follow the interrupt through the resumed high-byte IF store.
    thumb = ROOT / "samples/thumb"
    compare(tools, thumb / "board.fab", thumb / "train.rom", 241168, [
        (241130, "stall", 1), (241136, "stall", 0),
    ], first=240632)


def keypad(tools):
    # Build KEYCNT with byte writes. Hold A+B through IF acknowledgement.
    compare(tools, ROOT / "tests/gba_keypad.fab", None, 14, [
        (0, "address", 0x04000132), (0, "byte", 1), (0, "data", 3), (0, "write", 1),
        (1, "address", 0x04000133), (1, "data", 0xc0), (2, "write", 0),
        (2, "pressed", 1), (3, "pressed", 0x203), (4, "address", 0x04000203),
        (4, "write", 1), (4, "data", 0x10), (5, "write", 0),
        (7, "pressed", 2), (8, "pressed", 3), (9, "reset", 1), (10, "reset", 0),
    ])
    thumb = ROOT / "samples/thumb"
    compare(tools, thumb / "board.fab", thumb / "keypad.rom", 245128, [
        (245000, "action", 1), (245000, "button_b", 1), (245000, "right", 1),
        (245000, "shoulder_l", 1), (245017, "stall", 1), (245023, "stall", 0),
    ], first=244992)


def display_interrupts(tools):
    # Enable all sources, matching line 160. Clear enables with a byte
    # store on the edge entering VBlank, then read VCOUNT.
    compare(tools, ROOT / "tests/gba_status.fab", None, 197136, [
        (0, "write", 1), (0, "address", 0x04000004), (0, "data", 0xa038),
        (1, "write", 0), (197119, "write", 1), (197119, "byte", 1),
        (197119, "data", 0), (197120, "write", 0), (197121, "address", 0x04000006),
    ], first=196880)
    # Follow the split at line 62, stall the first HBlank acknowledgement,
    # then check every video store through the end of the first road row.
    thumb = ROOT / "samples/thumb"
    compare(tools, thumb / "board.fab", thumb / "road.rom", 78048, [
        (77394, "stall", 1), (77403, "stall", 0),
    ], first=76376)


def timer_cartridge(tools):
    # Simultaneous clears and requests, including a high-byte IF write.
    compare(tools, ROOT / "tests/gba_irq.fab", None, 16, [
        (0, "address", 0x04000200), (0, "data", 0xffff), (0, "write", 1),
        (1, "address", 0x04000208), (1, "requests", 0x2008),
        (2, "address", 0x04000203), (2, "requests", 8), (2, "byte", 1),
        (3, "address", 0x04000202), (4, "requests", 0),
        (5, "write", 0), (6, "requests", 0x3fff), (7, "reset", 1),
        (8, "reset", 0), (9, "requests", 0),
    ])
    # The slowest divider feeds a chain of three count-up stages.
    events = [(0, "write", 1)]
    for i in range(4):
        port = 0x04000100 + 4 * i
        events.extend([(i * 2, "address", port), (i * 2, "data", 0xffff),
                       (i * 2 + 1, "address", port + 2), (i * 2 + 1, "data", 0xc7)])
    events.extend([(8, "write", 0), (1026, "reset", 1)])
    compare(tools, ROOT / "tests/gba_timers.fab", None, 1030, events)

    # Pulse 128 wraps all four timers. Hold the IF acknowledgement
    # across a stall, then compare every write of the three verticals.
    thumb = ROOT / "samples/thumb"
    compare(tools, thumb / "board.fab", thumb / "scope.rom", 247520, [
        (247179, "stall", 1), (247185, "stall", 0),
    ], first=247168)


def thumb_cartridge(tools):
    # Fetch real Thumb halfwords, delay a transfer, and reset the
    # processor while the program expands an image into video RAM.
    thumb = ROOT / "samples/thumb"
    compare(tools, thumb / "board.fab", thumb / "program.rom", 1024, [
        (10, "stall", 1), (34, "stall", 0),
        (57, "stall", 1), (60, "stall", 0),  # hold the first byte merge
        (110, "stall", 1), (125, "reset", 1), (126, "reset", 0),
        (133, "stall", 0), (257, "action", 1),
    ])


if __name__ == "__main__":
    main()
