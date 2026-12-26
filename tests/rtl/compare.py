"""Compare every exported signal with Fabrica's trace on both sides of each edge."""

import argparse
import json
from pathlib import Path
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[2]


def testbench(nodes, media, count, events):
    lines = [
        "module differential;",
        "  logic clk = 0;",
        f"  logic [{8*len(media)-1}:0] media = {8*len(media)}'h{media[::-1].hex()};",
    ]
    inputs = {}
    for i, node in enumerate(nodes):
        width = node["width"]
        lines.append(f"  wire [{width-1}:0] n_{i};")
        if node["op"] == "input":
            lines.append(f"  logic [{width-1}:0] in_{i} = 0;")
            inputs[node["name"]] = (i, width)
    lines += [
        "  fabrica board (.*);",
        "  initial begin",
        f"    for (int tick = 0; tick < {count}; ++tick) begin",
    ]
    for tick, name, value in events:
        i, width = inputs[name]
        lines.append(f"      if (tick == {tick}) in_{i} = {width}'d{value};")
    fmt = " ".join("%0d" for _ in nodes)
    nets = ", ".join(f"n_{i}" for i in range(len(nodes)))
    sample = f'      #1; $display("sample {fmt}", {nets});'
    lines += [sample, "      clk = 1;", sample, "      clk = 0;",
              "    end", "    $finish;", "  end", "endmodule"]
    return "\n".join(lines) + "\n"


def compare(tools, source, rom, count, events):
    args = [tools.fabrica, "trace", source, "--rom", rom, "--edges", str(count)]
    for tick, name, value in events:
        args.extend(["--set", str(tick), name, str(value)])
    trace = json.loads(subprocess.check_output(args))
    nodes = trace["nodes"]
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        design = work / "fabrica.sv"
        bench = work / "differential.sv"
        design.write_bytes(subprocess.check_output([tools.fabrica, "verilog", source]))
        bench.write_text(testbench(nodes, rom.read_bytes(), count, events))
        subprocess.run(
            [tools.verilator, "--binary", "--timing", "--top-module", "differential",
             design, bench], cwd=work, check=True, stdout=subprocess.DEVNULL,
        )
        result = subprocess.check_output([work / "obj_dir/Vdifferential"], text=True)
    rows = [line.split()[1:] for line in result.splitlines() if line.startswith("sample ")]
    if len(trace["edges"]) != count or len(rows) != 2 * count:
        raise SystemExit(f"{source.name} incomplete trace")
    for tick, edge in enumerate(trace["edges"]):
        for offset, phase in enumerate(("before", "after")):
            actual = rows[2 * tick + offset]
            for node, expected, value in zip(nodes, edge[phase], actual, strict=True):
                if int(value) != expected:
                    raise SystemExit(
                        f"{source.name} {phase} edge {tick}, {node['name']} "
                        f"expected {expected}, saw {value}"
                    )
    print(f"{source.name} matched {len(nodes)} signals before and after {count} edges")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("fabrica")
    parser.add_argument("--verilator", default="verilator")
    tools = parser.parse_args()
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


if __name__ == "__main__":
    main()
