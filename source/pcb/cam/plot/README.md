# Plotting and drill output

[PCB design](../../README.md) · [Public entry points](../gerber.omg) · [Checks](../drc.omg) · [Artwork regressions](../../tests/plane_artwork_test.omg)

All inputs use integer micrometres. Supply writable byte storage. A zero return means the entire file is unusable, including any prefix already written.

| Need | Implementation |
| --- | --- |
| Copper regions, pads, via annuli and traces | [copper.omg](copper.omg) |
| Plane clearances and split-net rules | [planes.omg](planes.omg) |
| Shared coordinate and aperture serialization | [format.omg](format.omg) |
| Profile and Excellon drills | [machining.omg](machining.omg) |
| Mask, paste, legend and board inventory | [assembly.omg](assembly.omg) |
| Export reviewed assembly selections and positions | [order.omg](order.omg) and [tests](order_test.omg) |
| Shared legend strokes and first-terminal marks | [legend.omg](legend.omg) and [orientation.omg](orientation.omg) |
| Read emitted flash and stroke counts | [gerber_verify.omg](../gerber_verify.omg) |

## Assembly records

An exported board contains placement **geometry**. That geometry leaves the exact part, supplier number and assembly orientation undecided. [Catalogue](../../core/catalog.omg) entries suggest possibilities for schematic review. Their package or designator heuristics can assign a completely different chip. No ordering writer reads them.

* Call `gerber.write_inventory(board, output)` for an inspection CSV of board sites. Its fields are identifiers, kind, board face, position and envelope. Printed switches remain in this list.
* For a reviewed JLCPCB assembly, make one `order.Line` per footprint in board order. Use `order.install(reviewed_site, record, mpn, package_name, lcsc, degrees)` or `order.omit(reviewed_site, record)`. Each record must identify an external signoff covering that exact board revision, land pattern, manufacturer part number, supplier item, face, centre and rotation. Load the **reviewed snapshot** of the site so that changes since review are detectable. The software checks the supplied data for consistency. It cannot attest the record, verify availability or infer component orientation.
* Use footprint centre coordinates relative to the board’s lower left, in micrometres. The angle is the reviewed integer rotation in degrees from 0 through 359 for that supplier and face. The exporter preserves these values including bottom-face coordinates. The supplier code is an uppercase `C` followed by a positive decimal integer. A record, MPN or package field may use up to 64 ASCII letters, digits or `-._/+#`, starting with a letter or digit. The board’s own reference field allows up to 16 bytes.
* `order.write(board, lines, bom, cpl)` takes separate writable byte buffers. Use both prefixes `bom_bytes` and `cpl_bytes` only when `ok` is true. Omitted sites appear in neither file. Failure returns both lengths zero and identifies the zero-based row when applicable. It rejects incomplete plans, changed sites, repeated references, conflicting part identities, invalid CSV fields, placement of bare switch contacts and undersized output buffers.
* The order contains no stencil data. Verify stencil artwork independently against the approved population and assembly process.

```sh
omega build --offline --compare-tests --group OrderTests::run source/pcb/build.omg
```

## Copper polarity

1. Image all rectangular zones on this layer with dark polarity.
2. Switch to clear polarity. Expand each foreign via by the local gap on every side of its **outer annulus**. Do the same for foreign pads and strokes on the chosen layer. Round-ended traces keep their endpoints and gain twice the gap in diameter. Clear mechanical holes and outline notches regardless of net. For an odd notch dimension, round out by one micrometre to support integer flash centres.
3. Restore dark polarity and image pads, via annuli and traces at their original sizes. A clearance cannot be left to the drill operation. Drilling the centre of a solid copper flash leaves the surrounding copper connected.

Use at least the board's minimum clearance. Raise it to each affected zone's requirement where larger. Different-net zones require separation and all planes need a positive net ID and board edge margin. The overlap screen uses rectangular bounds, including the swept bounds of diagonal traces. At a split, a single clear mark may cut a same-net plane as well as clearing another. This unsupported case returns zero until the layout or the artwork is clipped. No unbounded region subdivision is attempted.

### Plane setback

Use [`BoardOutline.plane_edge_um`](../../core/board.omg) for a minimum distance from a pour to a milled board edge. Zero preserves the original plot rules. For a positive value up to 50,000 µm, place zone rectangles that far inside the outer dimensions. At a rectangular notch, [the plotter](planes.omg) clears at least that distance, keeping any larger board or zone gap. Other nets and mounting holes keep their normal isolation. For an explicitly routed perimeter the whole zone must already fit and the profile clearance must cover the requested setback.

[Gerber readback](../readback/gerber.omg) checks the actual dark regions and subsequent rectangular clear flashes. It rejects a missing or undersized notch cut even when connectivity is unchanged. The supported plot style uses one rectangle covering each affected notch. This test concerns the pour. Verify pads and traces separately, including copper imaged after the clear pass. [`perimeter.inspect_margin`](../perimeter.omg) checks the untrimmed rectangles and can report overlaps when the plotter cuts them back.

The KiCad board property `Fabrica.PlaneEdgeUm` preserves this request when Fabrica rereads its original export. External editors can discard this metadata. Keep the source board, set the board-edge rule in the KiCad project separately and refill zones before plotting. Increasing the zone's pad clearance can disconnect narrow plane bridges.

## Through-hole terminals

An owned circular barrel flashes its full outside diameter on each copper layer and adds a mask opening on both sides with 75 µm radial expansion. These parts get no paste aperture. Unowned vias keep the existing tented mask policy. Code 22 indicates a missing, invalid or ambiguous drill parent.

For an oblong hole in a rectangular contact use [`add_plated_path`](../../core/board.omg). Supply the tool centre at each endpoint in absolute board micrometres, its diameter, net ID, pin owner, copper centre and land dimensions. Both endpoints must lie on the integer grid and differ. The board stores the start plus half the signed travel truncated towards zero as its `Via` anchor. Offsets locate copper relative to that anchor. Resolve the complete path with `tool_path`, including odd travel and reversed directions. `add_slotted_pad` accepts a midpoint and a `Slot` when both travel components are even. A 1.35 × 2.20 mm vertical opening uses a 1,350 µm cutter and 850 µm of Y travel.

The minimum copper beyond the two endpoint disks determines the reported annulus. Apply process margins separately. Same-net drill interference uses the swept disk. Other nets must clear the entire rectangular land. The KiCad exchange subset couples oval orientation to unrotated copper and uses integer micrometre anchors. Board export returns zero for oblique travel or half-grid centres. Reversing an axial stroke changes only its G85 direction. Run [ToolPathTests](../../tests/tool_path_test.omg) to check signed travel, split readback, clearance and unsupported KiCad cases.

Use `emit_plated_drills` for vias, numbered through contacts and G85 slots, and `emit_nonplated_drills` for mechanical holes. The [production bundle](../../../manufacturing/README.md) includes both files. Each class has its own tool table even when diameters match. `emit_excellon` continues to emit a combined stream for existing analysis clients. Its coordinates alone cannot establish plating intent. Confirm tool selection, G85 support, plating, mask dams and finished hole tolerances with the board house.

## Legend registration

The [3D artwork](../../../rendering/artwork/README.md) and plotter share 150 µm courtyard and vector lettering strokes. Lower-face text is mirrored in board coordinates for reading from below. A 400 µm dot identifies a unique terminal 1 on a QFP, SOIC, connector, header or LED. The available locations sit beside the actual surface land or offset through-hole land. Suppress the dot when both locations lack material or encounter an exclusion. Generic resistors and capacitors carry no polarity assumption.

[Bare contact banks](../../README.md#bare-contact-banks) use one exact rectangular mask opening. Their pads define copper only. The legend excludes the full bank and its lands and the stencil remains closed. Neither assembly placement nor a component order can be derived from a contact bank.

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
