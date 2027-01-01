# Electrical readback of plotted copper

[PCB design](../../README.md) · [Plotting](../plot/README.md) · [Public checks](inspect.omg) · [Regressions](../../tests/readback_test.omg)

Run this after the design rule and model connectivity checks. A filled rectangle in the layout model can hide a break where another net's trace clears a passage through the pour. The [split-plane test](../../tests/readback_test.omg) reproduces that failure and verifies a physical bridge on the opposite face. Another fixture reproduces a short in the older dark-only output.

## Inspection entry points

Use `inspect.check_generated(board, pitch_um, scratch)` to emit and inspect one file at a time in memory. Supply a mutable byte slice large enough for the longest file. Short output buffers or rejected plots fail the inspection.

Use [fab_pack.verify_board_zip](../../../manufacturing/README.md#bare-board-gerbers-and-machining) to verify the stored manufacturing ZIP directly, including member checksums and both drill classes.

Use `inspect.verify_split(board, pitch_um, plated, plain, top, bottom, in1, in2)` for the two drill files from a [manufacturing ZIP](../../../manufacturing/README.md). This and `check_generated` verify that each tool operation belongs to its specified class, including both endpoints of each G85 slot. Use `inspect.verify(board, pitch_um, drill, top, bottom, in1, in2)` for a combined drill file. Pass only the populated bytes in each slice and empty inner slices for a two-layer board. The parser supports the exact absolute metric Gerber and Excellon subset emitted by Fabrica. It checks the copper layer tags, 4.3 format, units, aperture table, dark and clear polarity, rectangular regions, round-ended strokes and flashes. It rejects other formats and commands.

The [report](components.omg) gives the first pair of shorted nets, first open net, additional disconnected components, floating copper and the first floating component's layer and position. One contact means one pad centre or one via probe on one layer. The drill checker matches every declared tool hit by diameter and position and rejects missing, duplicate and extra hits. The artwork must contain the correct circular flash for a via or offset rectangular flash for a slotted pin on every layer after the last clearance operation. An intact conductive annulus is modeled as one component through the plated barrel. The board identifies the plated holes. The combined drill file does not certify plating.

## How the check works

| Stage | Source |
| --- | --- |
| Decode files without using plotter geometry | [tokens](decode.omg), [copper](gerber.omg), [drill hits](drills.omg) |
| Apply dark and clear objects in file order | [sampled runs](raster.omg) |
| Connect neighbouring runs and plated holes | [component labels](components.omg) |
| Compare electrical terminals and mechanical keepouts | [probes](terminals.omg) |

The sampler stores two rows of copper runs. Connectivity requires shared sample edges. Sampling starts at the board origin. Rectangular coverage includes the lower and left edges and excludes the opposite edges so touching rectangles share one boundary. Capacity is 3,680 primitives per file and 8,192 component labels across all layers. Linear strokes wider than 100 mm are outside the supported range. Labels may merge during the sweep. Capacity exhaustion fails the check.

Use a positive pitch in integer micrometres. Keep at least four samples across the board's minimum trace width, clearance, each pad dimension and each annular ring width. Supply positive pad and via net IDs. Try 25 µm first and compare against a finer pitch such as 10 µm. Report the pitch with the result. Sub-grid defects can disappear, small islands can be missed and narrow webs can break under sampling. The check measures connectivity and mechanical keepouts. It does not reconstruct a manufacturing netlist, prove all copper clearances, certify process capability, or prove every intended feature was plotted.

Run the comparisons from the repository root.

```sh
omega build --offline --compare-tests --group ReadbackTests::run --psi-work-budget 300000000 source/pcb/build.omg
```
