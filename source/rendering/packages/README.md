# Physical package surfaces

[Rendering](../README.md) · [Mechanical placement](../parts/package_mount.omg) · [Land geometry](../../pcb/footprints/electrolytic.omg)

Use [electrolytic.emit](electrolytic.omg) for a square-carrier, polarised SMD aluminium can. The caller supplies the case drawing in micrometres, footprint owner, expected nets, cardinal direction to pin 1 and frame at the board underside. Locate the top face by board thickness. Exclude that owner's raised pads from the board texture. The board face closes the lower pad boundaries. Discard the packet if placement, contact or output capacity fails.

Call `seat` independently on each numbered land. Its `bearing` result requires a centred rectangular pad on the correct net and side, full width across the tab and positive axial overlap beyond the half-round. The gross area excludes the entire half-round. Pass the returned contact window to [bearing.inspect](../../pcb/footprints/bearing.omg) for deductions from board drills. The emitter refuses unsupported or wrong-net seats and non-plated holes in contact. It permits a same-net barrel with residual support. See [drilled lands](#drilled-lands) for the plated wall and the underside of the tab. A negative toe or heel margin indicates unsupported metal. `nominal_land` compares the published bounding dimensions and pitch. Neither result validates paste, mask, corner shape, reflow, voltage or component availability.

The assembled exterior shares edges at the copper, terminal, carrier and cup. A drawing supplies the chamfer, roll radius, bead centre and depth. The section samples both rolls and the bead before revolving the skin in sixteen sectors. The cathode chord occupies its own part of the flat lid at 30% of the can radius. There is no overlay. The display uses the bounding rectangle for the round-ended terminal, a chord at the rounded carrier corners and a flat carrier top. Raised moulding ears, seal, internal winding and solder are outside this model.

Run [CanTests](electrolytic_test.omg) with `omega build --offline --compare-tests --group CanTests::run --psi-work-budget 1000000000 source/rendering/build.omg` from the repository root. Cases exercise the actual vertex stream, winding, bearing, opposite polarity, off-centre seats, malformed stock, capacity and recommended land dimensions.

## Solid surface lands

Use [raised_land.rectangular](raised_land.omg) for closed rectangular copper pads that stay on the board when a connector moves. Pass the bare underside frame, board, [mount pattern](../parts/package_mount.omg), positive foil gauge in micrometres and a style with the board's part ID. Select `ABOVE` for the top face or `BELOW` for the bottom. Omit the same owners from the laminate texture. The package drawing must start terminal contact at the **outer** face of the foil. Leave raised pads under formed leads to their corresponding package emitters.

The pattern must match all terminals and locators of one footprint. The emitter checks each surface pad against the complete board contour at the prescribed positive clearance, then checks its full rectangular support against all drills and slots. Any cut needs a separate [drilled land](#drilled-lands). Invalid input or short output buffers return false before emitting any geometry. Budget 24 vertices and 36 opaque indices per surface land. These sections describe the nominal stack. Check DRC, solder, finish and mask allowances separately.

[The section tests](raised_land_test.omg) intersect the indexed faces of 18 µm foil on both sides of a 1.600 mm board and 35 µm foil on top. The general [box_s](../parts/parts_3d.omg) presentation primitive keeps its 20 µm minimum. At 18 µm it penetrates the laminate by 1 µm and raises the terminal seat by 1 µm. `rectangular` uses the same triangles with measured bounds. Run `omega build --offline --compare-tests --group RaisedLandTests::run --psi-work-budget 1000000000 source/rendering/build.omg` from the repository root.

## Drilled lands

Use [profile_board.emit_drilled](../parts/profile_board.omg) with `ALL_DRILLS` when assembling plated land contacts. The substrate cuts every barrel as negative space. Its wall follows the recorded drill or axial slot with shared tangent normals. On a 0.30 mm drill, eight chords bound the inward radial error to 0.0115 mm. The bore and riser share a contour. The exposed terminal underside closes only its far end at the top of the copper.

For direct wires on rectangular plated terminals, call
[profile_board.open_land](../parts/profile_board.omg) with the same board,
drill index, frame and part ID. Use `COMPONENTS` or `ALL_DRILLS` for the
substrate. The two faces carry the specified foil thickness around the
actual drill or slot. The plated wall continues to both outside faces.
The tool must fit strictly inside the land even with its copper offset.
The [through-hole test](../tests/pcba_test.omg) casts rays through the
open bore, through the foil and alongside the land. No solder is assumed.
Each foil also closes on its own side of the laminate. The
[oblique section test](../tests/section_test.omg) crosses only one land
and checks for open or overlapping intervals with and without the board.
A missing contact face can pass the bore rays while failing this cut.

Both [formed leads](../parts/quad_flat_pack.omg) and [can tabs](electrolytic.omg) use [raised_land.inspect](raised_land.omg). A raised rectangular land may include one same-net plated cut entirely underneath a supported flat. Multiple cuts, partly exposed drills, nonplated cuts and wrong-net plated holes require a different drawing or emitter. The caller must discard an invalid assembly. For sizing and process review separately obtain the [bearing report](../../pcb/footprints/bearing.omg). No fill, cap plating or solder is assumed.

[FormedLeadsTests](../tests/pcba_test.omg) and [CanTests](electrolytic_test.omg) check registered through-drills with an [independent ray](bore_probe.omg) from below. A 1.600 mm board and 0.035 mm land must let the ray see the foot at 1.635 mm inside the bore and the substrate at 0 mm just outside it.
