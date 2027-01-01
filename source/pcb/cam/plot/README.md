# Plotting and drill output

[PCB design](../../README.md) · [Public entry points](../gerber.omg) · [Checks](../drc.omg) · [Artwork regressions](../../tests/plane_artwork_test.omg)

All inputs use integer micrometres. Supply writable byte storage. A zero return means the entire file is unusable, including any prefix already written.

| Need | Implementation |
| --- | --- |
| Copper regions, pads, via annuli and traces | [copper.omg](copper.omg) |
| Plane clearances and split-net rules | [planes.omg](planes.omg) |
| Shared coordinate and aperture serialization | [format.omg](format.omg) |
| Profile and Excellon drills | [machining.omg](machining.omg) |
| Mask, paste, legend, BOM and placement | [assembly.omg](assembly.omg) |
| Shared legend strokes and first-terminal marks | [legend.omg](legend.omg) and [orientation.omg](orientation.omg) |
| Read emitted flash and stroke counts | [gerber_verify.omg](../gerber_verify.omg) |

## Copper polarity

1. Image all rectangular zones on this layer with dark polarity.
2. Switch to clear polarity. Expand each foreign via by the local gap on every side of its **outer annulus**. Do the same for foreign pads and strokes on the chosen layer. Round-ended traces keep their endpoints and gain twice the gap in diameter. Clear mechanical holes and outline notches regardless of net. For an odd notch dimension, round out by one micrometre to support integer flash centres.
3. Restore dark polarity and image pads, via annuli and traces at their original sizes. A clearance cannot be left to the drill operation. Drilling the centre of a solid copper flash leaves the surrounding copper connected.

Use at least the board's minimum clearance. Raise it to each affected zone's requirement where larger. Different-net zones require separation and all planes need a positive net ID and board edge margin. The overlap screen uses rectangular bounds, including the swept bounds of diagonal traces. At a split, a single clear mark may cut a same-net plane as well as clearing another. This unsupported case returns zero until the layout or the artwork is clipped. No unbounded region subdivision is attempted.

## Through-hole terminals

An owned circular barrel flashes its full outside diameter on each copper layer and adds a mask opening on both sides with 75 µm radial expansion. These parts get no paste aperture. Unowned vias keep the existing tented mask policy. Code 22 indicates a missing, invalid or ambiguous drill parent. Use [`add_slotted_pad`](../../core/board.omg) for a rectangular contact with a plated oblong hole. Supply the centre of the straight tool stroke, its diameter and a `Slot` with land dimensions, offset and stroke. Exactly one of `stroke_x_um` and `stroke_y_um` is positive. It must be even to place both tool endpoints on the integer grid. A 1.35 × 2.20 mm tool envelope has a 1,350 µm drill and an 850 µm Y stroke. The offset moves copper relative to the tool centre, as in KiCad. Both ends must remain strictly within the land. The minimum remaining copper web takes the place of a circular annulus in the sampler. The slot reader accepts axis-aligned rectangular lands without pad or footprint rotation in this subset.

Use `emit_plated_drills` for vias, numbered through contacts and G85 slots, and `emit_nonplated_drills` for mechanical holes. The [production bundle](../../../manufacturing/README.md) includes both files. Each class has its own tool table even when diameters match. `emit_excellon` continues to emit a combined stream for existing analysis clients. Its coordinates alone cannot establish plating intent. Confirm tool selection, G85 support, plating, mask dams and finished hole tolerances with the board house.

## Legend registration

The [3D artwork](../../../rendering/artwork/README.md) and plotter share 150 µm courtyard and vector lettering strokes. Lower-face text is mirrored in board coordinates for reading from below. A 400 µm dot identifies a unique terminal 1 on a QFP, SOIC, connector, header or LED. The available locations sit beside the actual surface land or offset through-hole land. Suppress the dot when both locations lack material or encounter an exclusion. Generic resistors and capacitors carry no polarity assumption.

After drawing the entire legend, switch the layer to clear polarity. Flash a rectangle around every open surface pad, solderable barrel and membrane window on that face. Include nonplated holes and the drill envelope of tented vias. The rectangle extends 200 µm past the mask opening or drill edge. This allocates 100 µm for relative placement error and 100 µm of space. Confirm the budget with the fabricator. Round odd extents outwards to integral coordinates.

Count clear flashes separately from printed dots. In the handheld fixture, 61 generic corner marks become nine located marks. The remaining 256 flashes are exclusions. Verify both polarities in a CAM viewer. Clipping may shorten lettering, split a stroke or erase a small feature. This does not qualify minimum surviving ink width, full text legibility, edge trimming or stencil alignment.

## Verification boundaries

Check the [DRC](../drc.omg) and [connectivity](../connectivity.omg) reports before writing. The drill check measures from round via pads and unconnected mechanical drill walls to traces, rectangular pads and other via pads on every layer. Code 14 flags unseparated zones. Codes 15–17 identify the hole index and the pad, trace or via index. Codes 18–19 identify the via and the pad or trace index. Code 20 identifies two via drills with touching or overlapping walls, including repeated hits on one net. Code 21 identifies two touching or overlapping mechanical drills. A positive gap is required. The Excellon writer rejects drill conflicts and more than 32 distinct tool diameters. This nominal overlap check cannot establish a process-specific minimum drill web. A copper export rejects drill collisions before imaging, including a dark route that would be drawn back across a cleared hole.

The [syntax reader](../gerber_verify.omg) includes clear flashes and strokes in the totals. Inspect the separate clear counts and read the polarity and aperture dimensions. Use [electrical readback](../readback/README.md) to check the sampled post-pour connectivity. Reopen all copper and drill files together in an independent CAM viewer and compare connectivity against the intended netlist. The model checker treats a zone as a continuous rectangle. Plane islands, narrow connecting webs, thermals, drill plating, impedance and post-pour electrical connectivity still need manufacturing review.

Run the focused comparisons from the repository root.

```sh
omega build --offline --compare-tests --group PlaneArtworkTests::run --group EdaAdvancedTests::run --psi-work-budget 300000000 source/pcb/build.omg
```

[Membrane contacts](../../README.md#verify-a-membrane-switch) require explicitly numbered copper pads. The shared circular mask aperture leaves both isolated electrodes exposed under a moving pill. The legend writer clears a rectangle 0.20 mm beyond that opening to exclude neighbouring text. A generic tactile switch's body dimensions no longer cut an additional aperture. Exposed contact artwork must be declared by the board. Verify any legacy contact design before ordering.
